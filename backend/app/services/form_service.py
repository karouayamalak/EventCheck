import uuid
from datetime import date
from typing import Any

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.enums import (
    EventStatus,
    FieldType,
    InvitationStatus,
    PermissionCode,
    TicketStatus,
)
from app.models.forms import EventForm, FormField
from app.models.identity import User
from app.repositories.form_repository import FormRepository
from app.schemas.form import (
    EventFormCreateRequest,
    EventFormResponse,
    EventFormUpdateRequest,
    FormFieldInput,
    FormFieldResponse,
    FormResponseDetail,
    FormResponseListResponse,
    FormSubmitRequest,
)
from app.services.authorization_service import AuthorizationError, AuthorizationService

_EMAIL_ADAPTER = TypeAdapter(EmailStr)


class FormNotFoundError(Exception):
    """Raised when an event, form, or target ticket/application does not exist."""


class FormConflictError(Exception):
    """Raised when a form operation violates lifecycle, ownership, or uniqueness rules."""


class FormValidationError(Exception):
    """Raised when submitted form answers fail field or schema validation."""


def _serialize_form(form: EventForm) -> EventFormResponse:
    ordered_fields = sorted(form.fields, key=lambda f: (f.display_order, str(f.id)))
    return EventFormResponse(
        id=form.id,
        event_id=form.event_id,
        version_number=form.version_number,
        title=form.title,
        is_active=form.is_active,
        created_at=form.created_at,
        fields=[FormFieldResponse.model_validate(f) for f in ordered_fields],
    )


def _field_inputs_to_dicts(fields: list[FormFieldInput]) -> list[dict[str, Any]]:
    return [
        {
            "label": f.label,
            "field_type": f.field_type,
            "is_required": f.is_required,
            "validation_rules_json": f.validation_rules_json,
            "options_json": f.options_json,
            "display_order": f.display_order,
        }
        for f in fields
    ]


def _validate_and_normalize_answer(field: FormField, value: Any) -> Any:
    """Validate a submitted answer against the FormField's type, rules, and options."""
    rules = field.validation_rules_json or {}

    if field.field_type == FieldType.TEXT:
        if not isinstance(value, str):
            raise FormValidationError(f"Field '{field.label}' must be a text string.")
        cleaned = value.strip()
        if field.is_required and not cleaned:
            raise FormValidationError(f"Field '{field.label}' is required.")
        min_len = rules.get("min_length")
        max_len = rules.get("max_length")
        if min_len is not None and len(cleaned) < int(min_len):
            raise FormValidationError(
                f"Field '{field.label}' must be at least {min_len} characters."
            )
        if max_len is not None and len(cleaned) > int(max_len):
            raise FormValidationError(
                f"Field '{field.label}' must be at most {max_len} characters."
            )
        return cleaned

    if field.field_type == FieldType.EMAIL:
        if not isinstance(value, str):
            raise FormValidationError(f"Field '{field.label}' must be an email string.")
        try:
            validated = _EMAIL_ADAPTER.validate_python(value.strip())
        except ValidationError as exc:
            raise FormValidationError(
                f"Field '{field.label}' must be a valid email address."
            ) from exc
        return str(validated).strip().lower()

    if field.field_type == FieldType.NUMBER:
        if isinstance(value, bool) or not isinstance(value, int | float):
            raise FormValidationError(f"Field '{field.label}' must be a number.")
        min_val = rules.get("min_value", rules.get("min"))
        max_val = rules.get("max_value", rules.get("max"))
        if min_val is not None and value < min_val:
            raise FormValidationError(f"Field '{field.label}' must be >= {min_val}.")
        if max_val is not None and value > max_val:
            raise FormValidationError(f"Field '{field.label}' must be <= {max_val}.")
        return value

    if field.field_type == FieldType.DROPDOWN:
        if not isinstance(value, str):
            raise FormValidationError(f"Field '{field.label}' must be a string option.")
        options = list(field.options_json or [])
        if value not in options:
            raise FormValidationError(
                f"Field '{field.label}' must be one of the configured options."
            )
        return value

    if field.field_type == FieldType.MULTIPLE_CHOICE:
        if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
            raise FormValidationError(
                f"Field '{field.label}' must be a list of selected option strings."
            )
        if field.is_required and len(value) == 0:
            raise FormValidationError(f"Field '{field.label}' requires at least one selection.")
        options = set(field.options_json or [])
        if any(item not in options for item in value):
            raise FormValidationError(
                f"Field '{field.label}' contains an invalid option selection."
            )
        return value

    if field.field_type == FieldType.CHECKBOX:
        if not isinstance(value, bool):
            raise FormValidationError(f"Field '{field.label}' must be a boolean.")
        if field.is_required and value is not True:
            raise FormValidationError(f"Field '{field.label}' must be checked.")
        return value

    if field.field_type == FieldType.DATE:
        if not isinstance(value, str):
            raise FormValidationError(
                f"Field '{field.label}' must be an ISO-8601 date string (YYYY-MM-DD)."
            )
        try:
            parsed = date.fromisoformat(value.strip())
        except ValueError as exc:
            raise FormValidationError(
                f"Field '{field.label}' must be a valid YYYY-MM-DD date."
            ) from exc
        return parsed.isoformat()

    raise FormValidationError(f"Unsupported field type for '{field.label}'.")


class FormService:
    """Business logic for versioned dynamic event forms, submissions, and organizer access."""

    def __init__(
        self,
        form_repository: FormRepository | None = None,
        authorization_service: AuthorizationService | None = None,
    ) -> None:
        self.form_repository = form_repository or FormRepository()
        self.authorization_service = authorization_service or AuthorizationService()

    # ------------------------------------------------------------------
    # Club Manager / Admin form management
    # ------------------------------------------------------------------

    def create_form(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        payload: EventFormCreateRequest,
        current_user: User,
    ) -> EventFormResponse:
        """Create a new versioned dynamic form for an event."""
        try:
            event = self.form_repository.get_event_for_update(db, event_id)
            if event is None:
                raise FormNotFoundError("Event not found.")

            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

            next_version = self.form_repository.get_max_version_number(db, event.id) + 1
            if payload.is_active:
                self.form_repository.deactivate_active_forms(db, event.id)

            form = self.form_repository.create_form(
                db,
                event_id=event.id,
                version_number=next_version,
                title=payload.title,
                is_active=payload.is_active,
            )
            for item in _field_inputs_to_dicts(payload.fields):
                self.form_repository.add_field(db, form_id=form.id, **item)

            db.commit()
        except (FormNotFoundError, FormConflictError, AuthorizationError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise FormConflictError("Unable to create form due to a versioning conflict.") from exc

        loaded = self.form_repository.get_form_by_id(db, event_id=event.id, form_id=form.id)
        if loaded is None:
            raise RuntimeError("Newly created form could not be reloaded.")
        return _serialize_form(loaded)

    def list_event_forms(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User,
    ) -> list[EventFormResponse]:
        """List all form versions for an event (owning club manager or admin)."""
        event = self.form_repository.get_event_by_id(db, event_id)
        if event is None:
            raise FormNotFoundError("Event not found.")

        self.authorization_service.ensure_event_manager(
            db,
            user=current_user,
            club_id=event.club_id,
        )

        forms = self.form_repository.list_forms_by_event(db, event.id)
        return [_serialize_form(f) for f in forms]

    def update_form(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        form_id: uuid.UUID,
        payload: EventFormUpdateRequest,
        current_user: User,
    ) -> EventFormResponse:
        """Update a form; creates a new version if fields change on a form with responses."""
        try:
            event = self.form_repository.get_event_for_update(db, event_id)
            if event is None:
                raise FormNotFoundError("Event not found.")

            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

            form = self.form_repository.get_form_by_id_for_update(
                db,
                event_id=event.id,
                form_id=form_id,
            )
            if form is None:
                raise FormNotFoundError("Form not found.")

            has_submissions = self.form_repository.has_responses(db, form.id)
            fields_changing = payload.fields is not None

            if fields_changing and has_submissions:
                # Preserve historical form & answers by creating a new version
                next_version = self.form_repository.get_max_version_number(db, event.id) + 1
                new_is_active = (
                    payload.is_active if payload.is_active is not None else form.is_active
                )
                if new_is_active:
                    self.form_repository.deactivate_active_forms(db, event.id)
                new_title = payload.title if payload.title is not None else form.title
                target_form = self.form_repository.create_form(
                    db,
                    event_id=event.id,
                    version_number=next_version,
                    title=new_title,
                    is_active=new_is_active,
                )
                assert payload.fields is not None
                for item in _field_inputs_to_dicts(payload.fields):
                    self.form_repository.add_field(db, form_id=target_form.id, **item)
                result_form_id = target_form.id
            else:
                if payload.title is not None:
                    form.title = payload.title
                if payload.is_active is True and not form.is_active:
                    self.form_repository.deactivate_active_forms(db, event.id)
                    form.is_active = True
                elif payload.is_active is False:
                    form.is_active = False

                if payload.fields is not None:
                    self.form_repository.replace_fields(
                        db,
                        form=form,
                        fields_data=_field_inputs_to_dicts(payload.fields),
                    )
                result_form_id = form.id

            db.commit()
        except (FormNotFoundError, FormConflictError, AuthorizationError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise FormConflictError("Unable to update form due to a versioning conflict.") from exc

        loaded = self.form_repository.get_form_by_id(
            db,
            event_id=event.id,
            form_id=result_form_id,
        )
        if loaded is None:
            raise RuntimeError("Updated form could not be reloaded.")
        return _serialize_form(loaded)

    def set_form_active(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        form_id: uuid.UUID,
        active: bool,
        current_user: User,
    ) -> EventFormResponse:
        """Activate or deactivate a specific form version."""
        try:
            event = self.form_repository.get_event_for_update(db, event_id)
            if event is None:
                raise FormNotFoundError("Event not found.")

            self.authorization_service.ensure_event_manager(
                db,
                user=current_user,
                club_id=event.club_id,
            )

            form = self.form_repository.get_form_by_id_for_update(
                db,
                event_id=event.id,
                form_id=form_id,
            )
            if form is None:
                raise FormNotFoundError("Form not found.")

            if active:
                self.form_repository.deactivate_active_forms(db, event.id)
                form.is_active = True
            else:
                form.is_active = False

            db.commit()
        except (FormNotFoundError, AuthorizationError):
            db.rollback()
            raise

        loaded = self.form_repository.get_form_by_id(db, event_id=event.id, form_id=form.id)
        if loaded is None:
            raise RuntimeError("Form could not be reloaded.")
        return _serialize_form(loaded)

    # ------------------------------------------------------------------
    # Participant retrieval & submission
    # ------------------------------------------------------------------

    def get_active_form_for_event(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User | None,
    ) -> EventFormResponse:
        """Retrieve the active registration form for a published (or manager-visible) event."""
        event = self.form_repository.get_event_by_id(db, event_id)
        if event is None:
            raise FormNotFoundError("Event not found.")

        if event.status != EventStatus.PUBLISHED:
            if current_user is None:
                raise FormNotFoundError("Event not found.")
            try:
                self.authorization_service.ensure_event_manager(
                    db,
                    user=current_user,
                    club_id=event.club_id,
                )
            except AuthorizationError as exc:
                raise FormNotFoundError("Event not found.") from exc

        form = self.form_repository.get_active_form_by_event(db, event.id)
        if form is None:
            raise FormNotFoundError("No active registration form found for this event.")

        return _serialize_form(form)

    def submit_form_response(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        payload: FormSubmitRequest,
        current_user: User,
    ) -> FormResponseDetail:
        """Validate and persist a participant's answers to the event's active form."""
        try:
            event = self.form_repository.get_event_for_update(db, event_id)
            if event is None:
                raise FormNotFoundError("Event not found.")

            if event.status != EventStatus.PUBLISHED:
                raise FormConflictError("Forms can only be submitted for published events.")

            form = self.form_repository.get_active_form_by_event_for_update(db, event.id)
            if form is None:
                raise FormNotFoundError("No active registration form found for this event.")

            # Validate target entity ownership & event consistency
            if payload.ticket_id is not None:
                ticket = self.form_repository.get_ticket_by_id(db, payload.ticket_id)
                if ticket is None:
                    raise FormNotFoundError("Ticket not found.")
                if ticket.event_id != event.id:
                    raise FormConflictError("Ticket does not belong to this event.")
                if ticket.participant_id != current_user.id:
                    raise AuthorizationError("You do not own this ticket.")
                if ticket.status not in (TicketStatus.VALID, TicketStatus.USED):
                    raise FormConflictError(
                        "Form responses cannot be submitted for a cancelled or expired ticket."
                    )
                if self.form_repository.get_response_by_ticket(db, ticket.id) is not None:
                    raise FormConflictError(
                        "A form response has already been submitted for this ticket."
                    )
            else:
                assert payload.team_application_id is not None
                pair = self.form_repository.get_team_application_with_team(
                    db, payload.team_application_id
                )
                if pair is None:
                    raise FormNotFoundError("Team application not found.")
                application, team = pair
                if application.event_id != event.id or team.event_id != event.id:
                    raise FormConflictError("Team application does not belong to this event.")
                is_team_member = team.leader_user_id == current_user.id or any(
                    m.user_id == current_user.id
                    and m.invitation_status == InvitationStatus.ACCEPTED
                    for m in team.members
                )
                if not is_team_member:
                    raise AuthorizationError(
                        "You must be the team leader or an accepted team member to submit."
                    )
                if (
                    self.form_repository.get_response_by_team_application(db, application.id)
                    is not None
                ):
                    raise FormConflictError(
                        "A form response has already been submitted for this team application."
                    )

            # Validate answers against active form fields
            fields_by_id = {f.id: f for f in form.fields}
            submitted_by_id = {ans.field_id: ans.value for ans in payload.answers}

            unknown_ids = [fid for fid in submitted_by_id if fid not in fields_by_id]
            if unknown_ids:
                raise FormValidationError(
                    "Submitted answers reference unknown or inactive-version field IDs."
                )

            normalized_answers: list[tuple[uuid.UUID, Any]] = []
            for field in form.fields:
                if field.id not in submitted_by_id:
                    if field.is_required:
                        raise FormValidationError(f"Field '{field.label}' is required.")
                    continue
                raw_val = submitted_by_id[field.id]
                if raw_val is None:
                    if field.is_required:
                        raise FormValidationError(f"Field '{field.label}' is required.")
                    continue
                norm_val = _validate_and_normalize_answer(field, raw_val)
                normalized_answers.append((field.id, norm_val))

            response = self.form_repository.create_response(
                db,
                event_id=event.id,
                form_id=form.id,
                participant_id=current_user.id,
                ticket_id=payload.ticket_id,
                team_application_id=payload.team_application_id,
            )
            for field_id, norm_val in normalized_answers:
                self.form_repository.create_answer(
                    db,
                    form_id=form.id,
                    response_id=response.id,
                    field_id=field_id,
                    answer_value_json=norm_val,
                )

            db.commit()
        except (FormNotFoundError, FormConflictError, FormValidationError, AuthorizationError):
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            raise FormConflictError(
                "Unable to submit form response due to duplicate or integrity constraints."
            ) from exc

        loaded = self.form_repository.get_response_with_answers(db, response.id)
        if loaded is None:
            raise RuntimeError("Submitted form response could not be reloaded.")
        return FormResponseDetail.model_validate(loaded)

    # ------------------------------------------------------------------
    # Organizer response listing
    # ------------------------------------------------------------------

    def list_event_responses(
        self,
        db: Session,
        *,
        event_id: uuid.UUID,
        current_user: User,
        form_id: uuid.UUID | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> FormResponseListResponse:
        """List paginated form responses for an event (requires VIEW_FORM_RESPONSES)."""
        event = self.form_repository.get_event_by_id(db, event_id)
        if event is None:
            raise FormNotFoundError("Event not found.")

        self.authorization_service.ensure_event_organizer_permission(
            db,
            user=current_user,
            event_id=event.id,
            permission_code=PermissionCode.VIEW_FORM_RESPONSES,
        )

        items, total = self.form_repository.list_responses_by_event(
            db,
            event.id,
            form_id=form_id,
            limit=limit,
            offset=offset,
        )
        return FormResponseListResponse(
            event_id=event.id,
            total=total,
            limit=limit,
            offset=offset,
            items=[FormResponseDetail.model_validate(item) for item in items],
        )
