"""Request bodies: validation at the trust boundary."""
from datetime import date
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, HttpUrl, field_validator

from .models import ApplicationStatus, EduLevel, ProviderType, ScholarshipStatus, SourceKind
from .ph_geo import REGIONS, canonical_province


class Register(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    full_name: str = Field(min_length=2, max_length=200)
    accept_privacy: bool

    @field_validator("accept_privacy")
    @classmethod
    def must_accept(cls, v):
        if not v:
            raise ValueError("You must accept the terms of use and privacy notice to create an account")
        return v


class Login(BaseModel):
    email: str = Field(min_length=3, max_length=320)  # sign-in only looks the address up; no deliverability check
    password: str = Field(max_length=200)


class ForgotPassword(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class LinkToken(BaseModel):
    token: str = Field(max_length=1000)


class ResetPassword(LinkToken):
    password: str = Field(min_length=8, max_length=200)


class TwoFactorCode(BaseModel):
    code: str = Field(min_length=6, max_length=20)


class TwoFactorLogin(TwoFactorCode):
    mfa_token: str = Field(max_length=1000)


class ProfileIn(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=200)
    birth_date: date | None = None
    citizenship: str | None = Field(None, max_length=60)
    region: str | None = None
    province: str | None = None
    municipality: str | None = Field(None, max_length=120)
    barangay: str | None = Field(None, max_length=120)
    education_level: EduLevel | None = None
    school: str | None = Field(None, max_length=200)
    degree_program: str | None = Field(None, max_length=200)
    course: str | None = Field(None, max_length=200)
    year_level: int | None = Field(None, ge=1, le=12)
    gwa: float | None = Field(None, ge=1.0, le=5.0, description="Philippine 1.00-5.00 scale")
    achievements: str | None = Field(None, max_length=2000)
    previous_scholarships: str | None = Field(None, max_length=2000)

    @field_validator("region")
    @classmethod
    def valid_region(cls, v):
        if v and v not in REGIONS:
            raise ValueError("Unknown region code")
        return v

    @field_validator("province")
    @classmethod
    def valid_province(cls, v):
        if v and not canonical_province(v):
            raise ValueError("Unknown province")
        return canonical_province(v) if v else v

    @field_validator("birth_date")
    @classmethod
    def sane_birth(cls, v):
        if v and not (date(1940, 1, 1) <= v <= date.today()):
            raise ValueError("Invalid birth date")
        return v


SpecialCat = Literal["PWD", "IP", "SOLO_PARENT", "4PS"]


class FinancialIn(BaseModel):
    consent: bool = Field(description="Explicit consent to process sensitive personal information for matching")
    monthly_household_income: float | None = Field(None, ge=0, le=10_000_000)
    household_members: int | None = Field(None, ge=1, le=40)
    dependents: int | None = Field(None, ge=0, le=40)
    parent_employment: str | None = Field(None, max_length=300)
    special_categories: list[SpecialCat] | None = None
    other_circumstances: str | None = Field(None, max_length=1000)


class PreferencesIn(BaseModel):
    notify_new_match: bool | None = None
    notify_deadlines: bool | None = None
    notify_status_changes: bool | None = None
    notify_nearby: bool | None = None
    channel_email: bool | None = None
    channel_push: bool | None = None
    deadline_reminder_days: int | None = Field(None, ge=1, le=60)


class DeviceIn(BaseModel):
    expo_push_token: str = Field(pattern=r"^Expo(nent)?PushToken\[[\w-]+\]$")


class ApplicationIn(BaseModel):
    scholarship_id: int


class ApplicationPatch(BaseModel):
    status: ApplicationStatus | None = None
    notes: str | None = Field(None, max_length=5000)
    submitted_at: date | None = None


class DocumentPatch(BaseModel):
    is_ready: bool


class DocumentIn(BaseModel):
    name: str = Field(min_length=2, max_length=300)


class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=20000)  # long AI answers come back as history; trimmed to 2000 before use


class ChatIn(BaseModel):
    message: str = Field(min_length=2, max_length=2000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)


class SourceIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    kind: SourceKind
    url: str | None = Field(None, max_length=1000)
    category: ProviderType = ProviderType.OTHER
    provider_id: int | None = None
    enabled: bool = True
    interval_minutes: int = Field(24 * 60, ge=30, le=60 * 24 * 30)
    config: dict = Field(default_factory=dict)

    @field_validator("url")
    @classmethod
    def url_for_kind(cls, v, info):
        kind = info.data.get("kind")
        if kind in (SourceKind.RSS, SourceKind.WEBPAGE):
            HttpUrl(v or "")  # raises if invalid
        return v


class SourcePatch(BaseModel):
    name: str | None = None
    url: str | None = None
    category: ProviderType | None = None
    provider_id: int | None = None
    enabled: bool | None = None
    interval_minutes: int | None = Field(None, ge=30, le=60 * 24 * 30)
    config: dict | None = None


class ManualAnnouncement(BaseModel):
    text: str = Field(min_length=40, max_length=60000)
    url: str | None = Field(None, max_length=1000)
    title: str | None = Field(None, max_length=500)
    source_id: int | None = None
    published_on: date | None = None


class VerifyIn(BaseModel):
    action: Literal["APPROVE", "REJECT", "FLAG", "REOPEN"]
    notes: str | None = Field(None, max_length=3000)


class CriterionIn(BaseModel):
    kind: str
    value: str | None = None
    numeric_value: float | None = None
    description: str


class BenefitIn(BaseModel):
    kind: str
    amount: float | None = None
    period: str | None = None
    description: str


class ScholarshipPatch(BaseModel):
    title: str | None = Field(None, max_length=300)
    description: str | None = None
    scope: str | None = None
    slots: int | None = None
    duration: str | None = None
    renewal_conditions: str | None = None
    application_method: str | None = None
    application_instructions: str | None = None
    application_url: str | None = Field(None, max_length=1000, pattern=r"(?i)^https?://")
    is_fully_funded: bool | None = None
    has_application_fee: bool | None = None
    is_renewal_only: bool | None = None
    opens_on: date | None = None
    closes_on: date | None = None
    academic_year: str | None = None
    status_override: ScholarshipStatus | None = None
    clear_status_override: bool = False
    clear_conflicts: bool = False
    criteria: list[CriterionIn] | None = None
    benefits: list[BenefitIn] | None = None
    requirements: list[str] | None = None
    notes: str | None = None


class UserPatch(BaseModel):
    role: Literal["STUDENT", "ADMIN", "VERIFIER"] | None = None
    is_active: bool | None = None
    reset_two_factor: bool = False
