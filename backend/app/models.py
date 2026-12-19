"""Relational schema. Queryable scholarship facts live in typed tables; JSON only holds
raw extraction payloads, per-field provenance and job logs (genuinely variable data)."""
from __future__ import annotations

import enum
from datetime import date, datetime, timezone

from sqlalchemy import (
    JSON, Boolean, Date, DateTime, Enum, Float, ForeignKey, Index, Integer, String, Text,
    UniqueConstraint, false as sa_false,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.types import TypeDecorator

from .crypto import EncryptedString
from .db import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")


class UTCDateTime(TypeDecorator):
    """timestamptz on Postgres; SQLite drops tzinfo, so re-attach UTC on read to keep comparisons consistent."""
    impl = DateTime(timezone=True)
    cache_ok = True

    def process_result_value(self, value, dialect):
        return value.replace(tzinfo=timezone.utc) if value is not None and value.tzinfo is None else value


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def E(enum_cls):  # portable enum column (VARCHAR + CHECK), values stored as names
    return Enum(enum_cls, native_enum=False, length=32, validate_strings=True)


class Timestamped:
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, onupdate=utcnow)


# ---------- enums ----------
class Role(str, enum.Enum):
    STUDENT = "STUDENT"
    ADMIN = "ADMIN"
    VERIFIER = "VERIFIER"


class EduLevel(str, enum.Enum):
    SENIOR_HIGH = "SENIOR_HIGH"
    COLLEGE = "COLLEGE"
    GRADUATE = "GRADUATE"
    VOCATIONAL = "VOCATIONAL"


class ProviderType(str, enum.Enum):
    GOVERNMENT = "GOVERNMENT"
    LGU = "LGU"
    UNIVERSITY = "UNIVERSITY"
    FOUNDATION = "FOUNDATION"
    CORPORATE = "CORPORATE"
    NGO = "NGO"
    OTHER = "OTHER"


class SourceKind(str, enum.Enum):
    RSS = "RSS"
    WEBPAGE = "WEBPAGE"
    WEB_SEARCH = "WEB_SEARCH"
    FACEBOOK_PAGE = "FACEBOOK_PAGE"
    MANUAL = "MANUAL"


class ScholarshipStatus(str, enum.Enum):
    UPCOMING = "UPCOMING"
    OPEN = "OPEN"
    CLOSING_SOON = "CLOSING_SOON"
    ONGOING = "ONGOING"
    RENEWAL = "RENEWAL"
    CLOSED = "CLOSED"
    SUSPENDED = "SUSPENDED"
    UNKNOWN = "UNKNOWN"
    UNVERIFIED = "UNVERIFIED"


class VerificationStatus(str, enum.Enum):
    PENDING = "PENDING"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"
    FLAGGED = "FLAGGED"  # suspected misleading / fraudulent


class Provenance(str, enum.Enum):
    EXPLICIT = "EXPLICIT"              # stated verbatim by the provider
    AI_INTERPRETED = "AI_INTERPRETED"  # inferred by the extractor from unstructured text
    VERIFIED = "VERIFIED"              # confirmed by a verification officer


class CriterionKind(str, enum.Enum):
    REGION = "REGION"
    PROVINCE = "PROVINCE"
    MUNICIPALITY = "MUNICIPALITY"
    BARANGAY = "BARANGAY"
    EDUCATION_LEVEL = "EDUCATION_LEVEL"
    COURSE = "COURSE"
    YEAR_LEVEL = "YEAR_LEVEL"
    MAX_GWA = "MAX_GWA"          # PH scale: 1.00 best, 5.00 failing; student GWA must be <= value
    MIN_PERCENT_GRADE = "MIN_PERCENT_GRADE"
    MAX_INCOME = "MAX_INCOME"    # monthly household income, PHP
    MIN_AGE = "MIN_AGE"
    MAX_AGE = "MAX_AGE"
    CITIZENSHIP = "CITIZENSHIP"
    SPECIAL_CATEGORY = "SPECIAL_CATEGORY"  # PWD, IP, SOLO_PARENT, 4PS
    OTHER = "OTHER"              # free text; cannot be auto-evaluated


class BenefitKind(str, enum.Enum):
    TUITION = "TUITION"
    MONTHLY_ALLOWANCE = "MONTHLY_ALLOWANCE"
    BOOK_ALLOWANCE = "BOOK_ALLOWANCE"
    TRANSPORTATION = "TRANSPORTATION"
    LODGING = "LODGING"
    OTHER = "OTHER"


class JobStatus(str, enum.Enum):
    RUNNING = "RUNNING"
    SUCCEEDED = "SUCCEEDED"
    PARTIAL = "PARTIAL"
    FAILED = "FAILED"


class AnnouncementState(str, enum.Enum):
    NEW = "NEW"
    EXTRACTED = "EXTRACTED"
    NOT_SCHOLARSHIP = "NOT_SCHOLARSHIP"
    DUPLICATE = "DUPLICATE"
    FAILED = "FAILED"
    SKIPPED = "SKIPPED"  # a real scholarship, but already closed or renewal-only, so not stored


class MatchResult(str, enum.Enum):
    QUALIFIED = "QUALIFIED"
    LIKELY_QUALIFIED = "LIKELY_QUALIFIED"
    NEEDS_MORE_INFORMATION = "NEEDS_MORE_INFORMATION"
    UNVERIFIED_REQUIREMENTS = "UNVERIFIED_REQUIREMENTS"
    NOT_QUALIFIED = "NOT_QUALIFIED"


class ApplicationStatus(str, enum.Enum):
    PLANNING = "PLANNING"
    PREPARING = "PREPARING"
    SUBMITTED = "SUBMITTED"
    UNDER_REVIEW = "UNDER_REVIEW"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    WITHDRAWN = "WITHDRAWN"


# ---------- people ----------
class User(Timestamped, Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(200))
    role: Mapped[Role] = mapped_column(E(Role), default=Role.STUDENT)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    deleted_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    email_verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime())  # empty: nobody has proved they own the address
    token_version: Mapped[int] = mapped_column(Integer, default=0, server_default="0")  # bump = sign out everywhere
    # Two-step sign-in (staff): the secret is encrypted at rest; backup codes are stored only as SHA-256 hashes.
    totp_secret: Mapped[str | None] = mapped_column(EncryptedString)
    totp_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=sa_false())
    totp_last_step: Mapped[int | None] = mapped_column(Integer)
    backup_codes: Mapped[list | None] = mapped_column(JSONType)

    profile: Mapped[StudentProfile | None] = relationship(back_populates="user", cascade="all, delete-orphan", uselist=False)
    financial: Mapped[FinancialProfile | None] = relationship(cascade="all, delete-orphan", uselist=False)
    preferences: Mapped[UserPreference | None] = relationship(cascade="all, delete-orphan", uselist=False)


class StudentProfile(Base):
    __tablename__ = "student_profiles"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    birth_date: Mapped[date | None] = mapped_column(Date)
    citizenship: Mapped[str | None] = mapped_column(String(60), default="Filipino")
    region: Mapped[str | None] = mapped_column(String(80), index=True)
    province: Mapped[str | None] = mapped_column(String(80), index=True)
    municipality: Mapped[str | None] = mapped_column(String(120))
    barangay: Mapped[str | None] = mapped_column(String(120))
    education_level: Mapped[EduLevel | None] = mapped_column(E(EduLevel))
    school: Mapped[str | None] = mapped_column(String(200))
    degree_program: Mapped[str | None] = mapped_column(String(200))
    course: Mapped[str | None] = mapped_column(String(200))
    year_level: Mapped[int | None] = mapped_column(Integer)
    gwa: Mapped[float | None] = mapped_column(Float)  # PH 1.00-5.00 scale
    achievements: Mapped[str | None] = mapped_column(Text)
    previous_scholarships: Mapped[str | None] = mapped_column(Text)
    consent_sensitive_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, onupdate=utcnow)

    user: Mapped[User] = relationship(back_populates="profile")


class FinancialProfile(Base):
    """Sensitive personal information: encrypted at rest, only stored with explicit consent."""
    __tablename__ = "financial_profiles"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    monthly_household_income: Mapped[str | None] = mapped_column(EncryptedString)
    household_members: Mapped[int | None] = mapped_column(Integer)
    dependents: Mapped[int | None] = mapped_column(Integer)
    parent_employment: Mapped[str | None] = mapped_column(EncryptedString)
    special_categories: Mapped[str | None] = mapped_column(EncryptedString)  # comma list: PWD,IP,SOLO_PARENT,4PS
    other_circumstances: Mapped[str | None] = mapped_column(EncryptedString)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, onupdate=utcnow)


class UserPreference(Base):
    __tablename__ = "user_preferences"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    notify_new_match: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_deadlines: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_status_changes: Mapped[bool] = mapped_column(Boolean, default=True)
    notify_nearby: Mapped[bool] = mapped_column(Boolean, default=True)
    channel_email: Mapped[bool] = mapped_column(Boolean, default=False)
    channel_push: Mapped[bool] = mapped_column(Boolean, default=True)
    deadline_reminder_days: Mapped[int] = mapped_column(Integer, default=7)
    push_tokens: Mapped[list] = mapped_column(JSONType, default=list)


# ---------- scholarships ----------
class Provider(Timestamped, Base):
    __tablename__ = "scholarship_providers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200), unique=True)
    type: Mapped[ProviderType] = mapped_column(E(ProviderType), default=ProviderType.OTHER)
    website: Mapped[str | None] = mapped_column(String(500))
    description: Mapped[str | None] = mapped_column(Text)
    is_official: Mapped[bool] = mapped_column(Boolean, default=False)  # confirmed official entity


class Source(Timestamped, Base):
    __tablename__ = "scholarship_sources"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    kind: Mapped[SourceKind] = mapped_column(E(SourceKind))
    url: Mapped[str | None] = mapped_column(String(1000))  # feed/page URL, search query, or FB page id
    category: Mapped[ProviderType] = mapped_column(E(ProviderType), default=ProviderType.OTHER)
    provider_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_providers.id", ondelete="SET NULL"))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    interval_minutes: Mapped[int] = mapped_column(Integer, default=24 * 60)
    next_scan_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), index=True)
    last_scan_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    last_success_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    consecutive_failures: Mapped[int] = mapped_column(Integer, default=0)
    total_scans: Mapped[int] = mapped_column(Integer, default=0)
    total_failures: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str | None] = mapped_column(Text)
    config: Mapped[dict] = mapped_column(JSONType, default=dict)
    deleted_at: Mapped[datetime | None] = mapped_column(UTCDateTime())

    provider: Mapped[Provider | None] = relationship()

    @property
    def reliability(self) -> float | None:
        return None if not self.total_scans else round(1 - self.total_failures / self.total_scans, 3)


class Scholarship(Timestamped, Base):
    __tablename__ = "scholarship_opportunities"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(300))
    provider_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_providers.id", ondelete="SET NULL"), index=True)
    category: Mapped[ProviderType] = mapped_column(E(ProviderType), default=ProviderType.OTHER)
    description: Mapped[str | None] = mapped_column(Text)
    scope: Mapped[str | None] = mapped_column(String(20))  # MUNICIPAL|PROVINCIAL|REGIONAL|NATIONAL|INTERNATIONAL
    slots: Mapped[int | None] = mapped_column(Integer)
    duration: Mapped[str | None] = mapped_column(String(200))
    renewal_conditions: Mapped[str | None] = mapped_column(Text)
    application_method: Mapped[str | None] = mapped_column(String(40))
    application_instructions: Mapped[str | None] = mapped_column(Text)
    application_url: Mapped[str | None] = mapped_column(String(1000))
    announcement_url: Mapped[str | None] = mapped_column(String(1000))
    source_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_sources.id", ondelete="SET NULL"))
    announcement_published_at: Mapped[date | None] = mapped_column(Date)
    last_verified_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    is_renewal_only: Mapped[bool] = mapped_column(Boolean, default=False)
    is_fully_funded: Mapped[bool | None] = mapped_column(Boolean)
    has_application_fee: Mapped[bool | None] = mapped_column(Boolean)
    status: Mapped[ScholarshipStatus] = mapped_column(E(ScholarshipStatus), default=ScholarshipStatus.UNKNOWN, index=True)
    status_reason: Mapped[str | None] = mapped_column(Text)
    status_override: Mapped[ScholarshipStatus | None] = mapped_column(E(ScholarshipStatus))  # SUSPENDED etc. set by staff
    verification_status: Mapped[VerificationStatus] = mapped_column(E(VerificationStatus), default=VerificationStatus.PENDING, index=True)
    completeness: Mapped[float] = mapped_column(Float, default=0)
    conflicts: Mapped[list] = mapped_column(JSONType, default=list)  # human-readable conflict notes
    field_provenance: Mapped[dict] = mapped_column(JSONType, default=dict)  # {field: {provenance, evidence}}
    fingerprint: Mapped[str] = mapped_column(String(64), index=True)
    duplicate_of_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="SET NULL"))
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)  # synthetic dev data, badged in UI
    # Built only from a search-result summary (e.g. a Facebook post seen through search); shown with a "check the source" label.
    is_lead: Mapped[bool] = mapped_column(Boolean, default=False, server_default=sa_false())
    archived_at: Mapped[datetime | None] = mapped_column(UTCDateTime())

    provider: Mapped[Provider | None] = relationship()
    source: Mapped[Source | None] = relationship()
    criteria: Mapped[list[EligibilityCriterion]] = relationship(cascade="all, delete-orphan", order_by="EligibilityCriterion.id")
    benefits: Mapped[list[Benefit]] = relationship(cascade="all, delete-orphan", order_by="Benefit.id")
    requirements: Mapped[list[Requirement]] = relationship(cascade="all, delete-orphan", order_by="Requirement.sort")
    periods: Mapped[list[ApplicationPeriod]] = relationship(cascade="all, delete-orphan", order_by="ApplicationPeriod.id")

    @property
    def current_period(self) -> ApplicationPeriod | None:
        cur = [p for p in self.periods if p.is_current]
        return cur[-1] if cur else (self.periods[-1] if self.periods else None)


class ApplicationPeriod(Base):
    __tablename__ = "scholarship_application_periods"
    id: Mapped[int] = mapped_column(primary_key=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"), index=True)
    academic_year: Mapped[str | None] = mapped_column(String(20))
    opens_on: Mapped[date | None] = mapped_column(Date, index=True)
    closes_on: Mapped[date | None] = mapped_column(Date, index=True)
    is_current: Mapped[bool] = mapped_column(Boolean, default=True)
    provenance: Mapped[Provenance] = mapped_column(E(Provenance), default=Provenance.EXPLICIT)
    evidence: Mapped[str | None] = mapped_column(Text)


class EligibilityCriterion(Base):
    """Rows of the same kind are alternatives (OR); different kinds are all required (AND)."""
    __tablename__ = "scholarship_eligibility_criteria"
    __table_args__ = (Index("ix_criteria_kind_value", "kind", "value"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"), index=True)
    kind: Mapped[CriterionKind] = mapped_column(E(CriterionKind))
    value: Mapped[str | None] = mapped_column(String(200))   # normalized text value
    numeric_value: Mapped[float | None] = mapped_column(Float)
    description: Mapped[str] = mapped_column(Text)
    provenance: Mapped[Provenance] = mapped_column(E(Provenance), default=Provenance.EXPLICIT)
    evidence: Mapped[str | None] = mapped_column(Text)


class Benefit(Base):
    __tablename__ = "scholarship_benefits"
    id: Mapped[int] = mapped_column(primary_key=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"), index=True)
    kind: Mapped[BenefitKind] = mapped_column(E(BenefitKind), index=True)
    amount: Mapped[float | None] = mapped_column(Float)
    period: Mapped[str | None] = mapped_column(String(20))  # MONTHLY|SEMESTER|YEAR|ONE_TIME
    description: Mapped[str] = mapped_column(Text)
    provenance: Mapped[Provenance] = mapped_column(E(Provenance), default=Provenance.EXPLICIT)
    evidence: Mapped[str | None] = mapped_column(Text)


class Requirement(Base):
    __tablename__ = "scholarship_requirements"
    id: Mapped[int] = mapped_column(primary_key=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(300))
    description: Mapped[str | None] = mapped_column(Text)
    sort: Mapped[int] = mapped_column(Integer, default=0)
    provenance: Mapped[Provenance] = mapped_column(E(Provenance), default=Provenance.EXPLICIT)


# ---------- discovery ----------
class DiscoveryJob(Base):
    __tablename__ = "discovery_jobs"
    id: Mapped[int] = mapped_column(primary_key=True)
    source_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_sources.id", ondelete="SET NULL"), index=True)
    trigger: Mapped[str] = mapped_column(String(20), default="SCHEDULED")
    status: Mapped[JobStatus] = mapped_column(E(JobStatus), default=JobStatus.RUNNING)
    started_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    items_fetched: Mapped[int] = mapped_column(Integer, default=0)
    announcements_new: Mapped[int] = mapped_column(Integer, default=0)
    not_scholarship: Mapped[int] = mapped_column(Integer, default=0)
    scholarships_created: Mapped[int] = mapped_column(Integer, default=0)
    scholarships_updated: Mapped[int] = mapped_column(Integer, default=0)
    duplicates: Mapped[int] = mapped_column(Integer, default=0)
    extraction_failures: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(Text)
    log: Mapped[list] = mapped_column(JSONType, default=list)

    source: Mapped[Source | None] = relationship()


class DiscoveredAnnouncement(Base):
    __tablename__ = "discovered_announcements"
    id: Mapped[int] = mapped_column(primary_key=True)
    source_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_sources.id", ondelete="SET NULL"), index=True)
    job_id: Mapped[int | None] = mapped_column(ForeignKey("discovery_jobs.id", ondelete="SET NULL"))
    url: Mapped[str | None] = mapped_column(String(1000))
    title: Mapped[str | None] = mapped_column(String(500))
    content_text: Mapped[str] = mapped_column(Text)
    content_hash: Mapped[str] = mapped_column(String(64), unique=True)  # idempotency key
    published_at: Mapped[date | None] = mapped_column(Date)
    fetched_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)
    state: Mapped[AnnouncementState] = mapped_column(E(AnnouncementState), default=AnnouncementState.NEW, index=True)
    classification_reason: Mapped[str | None] = mapped_column(Text)
    scholarship_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="SET NULL"), index=True)
    error: Mapped[str | None] = mapped_column(Text)

    source: Mapped[Source | None] = relationship()


class AnnouncementExtraction(Base):
    __tablename__ = "announcement_extractions"
    id: Mapped[int] = mapped_column(primary_key=True)
    announcement_id: Mapped[int] = mapped_column(ForeignKey("discovered_announcements.id", ondelete="CASCADE"), index=True)
    method: Mapped[str] = mapped_column(String(20))  # LLM | HEURISTIC
    model: Mapped[str | None] = mapped_column(String(80))
    payload: Mapped[dict] = mapped_column(JSONType)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class Verification(Base):
    __tablename__ = "scholarship_verifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"), index=True)
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    action: Mapped[str] = mapped_column(String(30))
    notes: Mapped[str | None] = mapped_column(Text)
    changes: Mapped[dict] = mapped_column(JSONType, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)

    reviewer: Mapped[User | None] = relationship()


class StatusHistory(Base):
    __tablename__ = "scholarship_status_history"
    id: Mapped[int] = mapped_column(primary_key=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"), index=True)
    from_status: Mapped[str | None] = mapped_column(String(32))
    to_status: Mapped[str] = mapped_column(String(32))
    reason: Mapped[str | None] = mapped_column(Text)
    changed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


# ---------- student activity ----------
class StudentMatch(Base):
    __tablename__ = "student_scholarship_matches"
    __table_args__ = (UniqueConstraint("user_id", "scholarship_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"), index=True)
    result: Mapped[MatchResult] = mapped_column(E(MatchResult), index=True)
    score: Mapped[float] = mapped_column(Float)
    details: Mapped[dict] = mapped_column(JSONType)
    computed_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class SavedScholarship(Base):
    __tablename__ = "saved_scholarships"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class Application(Timestamped, Base):
    __tablename__ = "scholarship_applications"
    __table_args__ = (UniqueConstraint("user_id", "scholarship_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    scholarship_id: Mapped[int] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"))
    status: Mapped[ApplicationStatus] = mapped_column(E(ApplicationStatus), default=ApplicationStatus.PLANNING)
    notes: Mapped[str | None] = mapped_column(Text)
    submitted_at: Mapped[date | None] = mapped_column(Date)

    scholarship: Mapped[Scholarship] = relationship()
    documents: Mapped[list[ApplicationDocument]] = relationship(cascade="all, delete-orphan", order_by="ApplicationDocument.id")


class ApplicationDocument(Base):
    __tablename__ = "application_documents"
    id: Mapped[int] = mapped_column(primary_key=True)
    application_id: Mapped[int] = mapped_column(ForeignKey("scholarship_applications.id", ondelete="CASCADE"), index=True)
    requirement_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_requirements.id", ondelete="SET NULL"))
    name: Mapped[str] = mapped_column(String(300))
    is_ready: Mapped[bool] = mapped_column(Boolean, default=False)


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (UniqueConstraint("user_id", "dedupe_key"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(30))
    title: Mapped[str] = mapped_column(String(300))
    body: Mapped[str] = mapped_column(Text)
    scholarship_id: Mapped[int | None] = mapped_column(ForeignKey("scholarship_opportunities.id", ondelete="CASCADE"))
    dedupe_key: Mapped[str] = mapped_column(String(120))
    read_at: Mapped[datetime | None] = mapped_column(UTCDateTime())
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, index=True)


class RateHit(Base):
    """One rate-limited request. Kept in the database so limits hold across serverless instances and restarts."""
    __tablename__ = "rate_hits"
    __table_args__ = (Index("ix_rate_hits_lookup", "bucket", "key", "at"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    bucket: Mapped[str] = mapped_column(String(40))
    key: Mapped[str] = mapped_column(String(320))
    at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True)
    action: Mapped[str] = mapped_column(String(60))
    entity_type: Mapped[str | None] = mapped_column(String(60))
    entity_id: Mapped[int | None] = mapped_column(Integer)
    details: Mapped[dict] = mapped_column(JSONType, default=dict)
    ip: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), default=utcnow, index=True)
