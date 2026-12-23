import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import FieldType


class FormFieldInput(BaseModel):
    """Field definition payload when creating or updating an EventForm."""

    model_config = ConfigDict(extra="forbid")

    label: str = Field(min_length=1, max_length=200)
    field_type: FieldType
    is_required: bool = False
    validation_rules_json: dict[str, Any] | None = None
    options_json: list[str] | None = None
    display_order: int = Field(default=0, ge=0)

    @field_validator("label")
    @classmethod
    def clean_label(cls, value: str) -> str:
        """Trim whitespace and reject blank field labels."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field label cannot be blank.")
        return cleaned

    @model_validator(mode="after")
    def validate_field_configuration(self) -> "FormFieldInput":
        """Ensure select-type fields define non-empty string options."""
        if self.field_type in (FieldType.DROPDOWN, FieldType.MULTIPLE_CHOICE):
            if not self.options_json or len(self.options_json) == 0:
                raise ValueError(
                    f"{self.field_type.value} fields must provide a non-empty options_json list."
                )
            cleaned_options = [opt.strip() for opt in self.options_json if opt.strip()]
            if len(cleaned_options) != len(self.options_json):
                raise ValueError("Options cannot contain blank strings.")
            if len(set(cleaned_options)) != len(cleaned_options):
                raise ValueError("Options must be unique.")
            self.options_json = cleaned_options
        return self


class EventFormCreateRequest(BaseModel):
    """Payload to create a new versioned registration form for an event."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=2, max_length=200)
    is_active: bool = True
    fields: list[FormFieldInput] = Field(min_length=1)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str) -> str:
        """Trim whitespace and reject blank form titles."""
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Form title must be at least 2 non-whitespace characters.")
        return cleaned


class EventFormUpdateRequest(BaseModel):
    """Payload to update an existing form (or create a new version if responses exist)."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=2, max_length=200)
    is_active: bool | None = None
    fields: list[FormFieldInput] | None = Field(default=None, min_length=1)

    @field_validator("title")
    @classmethod
    def clean_title(cls, value: str | None) -> str | None:
        """Trim whitespace and reject blank form titles."""
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Form title must be at least 2 non-whitespace characters.")
        return cleaned


class FormFieldResponse(BaseModel):
    """Public/manager representation of a FormField."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    form_id: uuid.UUID
    label: str
    field_type: FieldType
    is_required: bool
    validation_rules_json: dict[str, Any] | None
    options_json: list[Any] | dict[str, Any] | None
    display_order: int


class EventFormResponse(BaseModel):
    """Representation of an EventForm version with ordered fields."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    version_number: int
    title: str
    is_active: bool
    created_at: datetime
    fields: list[FormFieldResponse] = Field(default_factory=list)


class FormAnswerSubmit(BaseModel):
    """Single answer submitted for a specific FormField."""

    model_config = ConfigDict(extra="forbid")

    field_id: uuid.UUID
    value: Any


class FormSubmitRequest(BaseModel):
    """Participant submission linking answers to a Ticket or TeamApplication."""

    model_config = ConfigDict(extra="forbid")

    ticket_id: uuid.UUID | None = None
    team_application_id: uuid.UUID | None = None
    answers: list[FormAnswerSubmit] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_single_target_and_unique_fields(self) -> "FormSubmitRequest":
        """Enforce XOR target entity and reject duplicate field_id entries."""
        has_ticket = self.ticket_id is not None
        has_team_app = self.team_application_id is not None
        if has_ticket == has_team_app:
            raise ValueError("Provide exactly one of ticket_id or team_application_id.")

        seen_fields: set[uuid.UUID] = set()
        for ans in self.answers:
            if ans.field_id in seen_fields:
                raise ValueError("Duplicate answer for the same field_id is not allowed.")
            seen_fields.add(ans.field_id)
        return self


class FormAnswerResponse(BaseModel):
    """Persisted FormAnswer returned to participants and authorized organizers."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    form_id: uuid.UUID
    field_id: uuid.UUID
    answer_value_json: Any


class FormResponseDetail(BaseModel):
    """Persisted FormResponse with its submitted answers."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    event_id: uuid.UUID
    form_id: uuid.UUID
    participant_id: uuid.UUID
    ticket_id: uuid.UUID | None
    team_application_id: uuid.UUID | None
    submitted_at: datetime
    answers: list[FormAnswerResponse] = Field(default_factory=list)


class FormResponseListResponse(BaseModel):
    """Paginated list of form submissions for an event."""

    event_id: uuid.UUID
    total: int
    limit: int
    offset: int
    items: list[FormResponseDetail] = Field(default_factory=list)
