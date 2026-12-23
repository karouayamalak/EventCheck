import uuid
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.enums import FieldType
from app.models.events import Event
from app.models.forms import EventForm, FormAnswer, FormField, FormResponse
from app.models.teams import Team, TeamApplication
from app.models.ticketing import Ticket


class FormRepository:
    """Data-access layer for EventForm, FormField, FormResponse, and FormAnswer."""

    # ------------------------------------------------------------------
    # Event & Form locking / queries
    # ------------------------------------------------------------------

    def get_event_by_id(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Fetch an Event by primary key."""
        return db.scalar(select(Event).where(Event.id == event_id))

    def get_event_for_update(self, db: Session, event_id: uuid.UUID) -> Event | None:
        """Lock and fetch an Event row using SELECT ... FOR UPDATE."""
        stmt = (
            select(Event)
            .where(Event.id == event_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_max_version_number(self, db: Session, event_id: uuid.UUID) -> int:
        """Return the highest version_number for event_id, or 0 if none exist."""
        val = db.scalar(
            select(func.max(EventForm.version_number)).where(EventForm.event_id == event_id)
        )
        return int(val or 0)

    def deactivate_active_forms(self, db: Session, event_id: uuid.UUID) -> None:
        """Deactivate any currently active EventForm for event_id and flush."""
        active_forms = list(
            db.scalars(
                select(EventForm).where(
                    EventForm.event_id == event_id,
                    EventForm.is_active.is_(True),
                )
            ).all()
        )
        for form in active_forms:
            form.is_active = False
        if active_forms:
            db.flush()

    def create_form(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        version_number: int,
        title: str,
        is_active: bool,
    ) -> EventForm:
        """Persist a new EventForm version and flush."""
        form = EventForm(
            event_id=event_id,
            version_number=version_number,
            title=title.strip(),
            is_active=is_active,
        )
        db.add(form)
        db.flush()
        db.refresh(form)
        return form

    def add_field(
        self,
        db: Session,
        *,
        form_id: uuid.UUID,
        label: str,
        field_type: FieldType,
        is_required: bool,
        validation_rules_json: dict[str, Any] | None,
        options_json: list[Any] | dict[str, Any] | None,
        display_order: int,
    ) -> FormField:
        """Persist a FormField on form_id and flush."""
        field = FormField(
            form_id=form_id,
            label=label.strip(),
            field_type=field_type,
            is_required=is_required,
            validation_rules_json=validation_rules_json,
            options_json=options_json,
            display_order=display_order,
        )
        db.add(field)
        db.flush()
        return field

    def replace_fields(
        self,
        db: Session,
        *,
        form: EventForm,
        fields_data: list[dict[str, Any]],
    ) -> None:
        """Delete existing FormField rows (when no responses exist) and insert new ones."""
        existing = list(db.scalars(select(FormField).where(FormField.form_id == form.id)).all())
        for row in existing:
            db.delete(row)
        db.flush()

        for item in fields_data:
            self.add_field(db, form_id=form.id, **item)

    def get_form_by_id(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        form_id: uuid.UUID,
    ) -> EventForm | None:
        """Fetch an EventForm scoped to event_id with its fields."""
        stmt = (
            select(EventForm)
            .options(selectinload(EventForm.fields))
            .where(EventForm.id == form_id, EventForm.event_id == event_id)
        )
        return db.scalar(stmt)

    def get_form_by_id_for_update(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        form_id: uuid.UUID,
    ) -> EventForm | None:
        """Lock and fetch an EventForm scoped to event_id."""
        stmt = (
            select(EventForm)
            .where(EventForm.id == form_id, EventForm.event_id == event_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def get_active_form_by_event(
        self,
        db: Session,
        event_id: uuid.UUID,
    ) -> EventForm | None:
        """Fetch the active EventForm for event_id with its fields."""
        stmt = (
            select(EventForm)
            .options(selectinload(EventForm.fields))
            .where(EventForm.event_id == event_id, EventForm.is_active.is_(True))
        )
        return db.scalar(stmt)

    def get_active_form_by_event_for_update(
        self,
        db: Session,
        event_id: uuid.UUID,
    ) -> EventForm | None:
        """Lock and fetch the active EventForm for event_id with its fields."""
        stmt = (
            select(EventForm)
            .options(selectinload(EventForm.fields))
            .where(EventForm.event_id == event_id, EventForm.is_active.is_(True))
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        return db.scalar(stmt)

    def list_forms_by_event(self, db: Session, event_id: uuid.UUID) -> list[EventForm]:
        """List all EventForm versions for event_id ordered newest version first."""
        stmt = (
            select(EventForm)
            .options(selectinload(EventForm.fields))
            .where(EventForm.event_id == event_id)
            .order_by(EventForm.version_number.desc())
        )
        return list(db.scalars(stmt).unique().all())

    def has_responses(self, db: Session, form_id: uuid.UUID) -> bool:
        """Return True if at least one FormResponse exists for form_id."""
        stmt = select(FormResponse.id).where(FormResponse.form_id == form_id).limit(1)
        return db.scalar(stmt) is not None

    # ------------------------------------------------------------------
    # Target ownership & FormResponse / FormAnswer persistence
    # ------------------------------------------------------------------

    def get_ticket_by_id(self, db: Session, ticket_id: uuid.UUID) -> Ticket | None:
        """Fetch a Ticket by primary key."""
        return db.scalar(select(Ticket).where(Ticket.id == ticket_id))

    def get_team_application_with_team(
        self,
        db: Session,
        application_id: uuid.UUID,
    ) -> tuple[TeamApplication, Team] | None:
        """Fetch a TeamApplication and its owning Team."""
        stmt = (
            select(TeamApplication, Team)
            .join(Team, Team.id == TeamApplication.team_id)
            .options(selectinload(Team.members))
            .where(TeamApplication.id == application_id)
        )
        row = db.execute(stmt).first()
        return (row[0], row[1]) if row is not None else None

    def get_response_by_ticket(self, db: Session, ticket_id: uuid.UUID) -> FormResponse | None:
        """Fetch an existing FormResponse for ticket_id."""
        return db.scalar(select(FormResponse).where(FormResponse.ticket_id == ticket_id))

    def get_response_by_team_application(
        self,
        db: Session,
        team_application_id: uuid.UUID,
    ) -> FormResponse | None:
        """Fetch an existing FormResponse for team_application_id."""
        return db.scalar(
            select(FormResponse).where(FormResponse.team_application_id == team_application_id)
        )

    def create_response(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        form_id: uuid.UUID,
        participant_id: uuid.UUID,
        ticket_id: uuid.UUID | None,
        team_application_id: uuid.UUID | None,
    ) -> FormResponse:
        """Persist a FormResponse and flush."""
        response = FormResponse(
            event_id=event_id,
            form_id=form_id,
            participant_id=participant_id,
            ticket_id=ticket_id,
            team_application_id=team_application_id,
        )
        db.add(response)
        db.flush()
        db.refresh(response)
        return response

    def create_answer(
        self,
        db: Session,
        *,
        form_id: uuid.UUID,
        response_id: uuid.UUID,
        field_id: uuid.UUID,
        answer_value_json: Any,
    ) -> FormAnswer:
        """Persist a FormAnswer and flush."""
        answer = FormAnswer(
            form_id=form_id,
            response_id=response_id,
            field_id=field_id,
            answer_value_json=answer_value_json,
        )
        db.add(answer)
        db.flush()
        return answer

    def get_response_with_answers(
        self,
        db: Session,
        response_id: uuid.UUID,
    ) -> FormResponse | None:
        """Fetch a FormResponse eager-loading its answers."""
        stmt = (
            select(FormResponse)
            .options(selectinload(FormResponse.answers))
            .where(FormResponse.id == response_id)
        )
        return db.scalar(stmt)

    def list_responses_by_event(
        self,
        db: Session,
        event_id: uuid.UUID,
        *,
        form_id: uuid.UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> tuple[list[FormResponse], int]:
        """List paginated FormResponse records with answers for an event."""
        base_filter = [FormResponse.event_id == event_id]
        if form_id is not None:
            base_filter.append(FormResponse.form_id == form_id)

        total = db.scalar(select(func.count(FormResponse.id)).where(*base_filter)) or 0
        stmt = (
            select(FormResponse)
            .options(selectinload(FormResponse.answers))
            .where(*base_filter)
            .order_by(FormResponse.submitted_at.desc(), FormResponse.id.desc())
            .limit(limit)
            .offset(offset)
        )
        items = list(db.scalars(stmt).unique().all())
        return items, total
