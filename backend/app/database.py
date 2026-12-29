from datetime import UTC, datetime

from sqlalchemy import (
    JSON,
    Float,
    ForeignKey,
    Index,
    String,
    create_engine,
    event,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker


def utc():
    return datetime.now(UTC).isoformat(timespec="milliseconds")


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    name: Mapped[str] = mapped_column(String(48), primary_key=True)
    role: Mapped[str]
    password: Mapped[str]


class SessionToken(Base):
    __tablename__ = "sessions"
    digest: Mapped[str] = mapped_column(primary_key=True)
    user: Mapped[str] = mapped_column(ForeignKey("users.name"))
    expires: Mapped[float] = mapped_column(Float)


class Environment(Base):
    __tablename__ = "environments"
    id: Mapped[int] = mapped_column(primary_key=True)
    tick: Mapped[int]
    settings: Mapped[dict] = mapped_column(JSON)
    state: Mapped[dict] = mapped_column(JSON)
    injection: Mapped[dict | None] = mapped_column(JSON)
    active: Mapped[int | None] = mapped_column(ForeignKey("incidents.id"))


class Incident(Base):
    __tablename__ = "incidents"
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str]
    status: Mapped[str] = mapped_column(index=True)
    severity: Mapped[str] = mapped_column(index=True)
    difficulty: Mapped[str]
    created: Mapped[str] = mapped_column(index=True)
    resolved: Mapped[str | None]
    start_tick: Mapped[int]
    affected: Mapped[list] = mapped_column(JSON)
    diagnosis: Mapped[dict | None] = mapped_column(JSON)
    report: Mapped[dict | None] = mapped_column(JSON)


class Record(Base):
    __abstract__ = True
    id: Mapped[int] = mapped_column(primary_key=True)
    incident_id: Mapped[int | None] = mapped_column(
        ForeignKey("incidents.id"), index=True
    )
    tick: Mapped[int] = mapped_column(index=True)
    timestamp: Mapped[str] = mapped_column(default=utc)
    data: Mapped[dict] = mapped_column(JSON)


class Event(Record):
    # Typed immutable journal for tasks, tool calls, messages, findings and approvals.
    __tablename__ = "events"
    kind: Mapped[str] = mapped_column(index=True)
    actor: Mapped[str]
    message: Mapped[str]
    __table_args__ = (Index("timeline", "incident_id", "id"),)


class Snapshot(Record):
    __tablename__ = "snapshots"
    __table_args__ = (Index("metric_time", "timestamp"),)


class Log(Record):
    __tablename__ = "logs"
    service: Mapped[str]
    severity: Mapped[str] = mapped_column(index=True)
    message: Mapped[str]
    trace_id: Mapped[str | None] = mapped_column(index=True)
    __table_args__ = (Index("service_time", "service", "timestamp"),)


class Trace(Record):
    __tablename__ = "traces"
    trace_id: Mapped[str] = mapped_column(unique=True)
    duration: Mapped[int]
    failed: Mapped[bool]
    __table_args__ = (Index("trace_time", "timestamp"),)


def database(url):
    engine = create_engine(url, pool_pre_ping=True)
    if engine.dialect.name == "sqlite":

        @event.listens_for(engine, "connect")
        def pragmas(db, _):
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("PRAGMA journal_mode=WAL")

    return sessionmaker(engine, expire_on_commit=False)


def public(row):
    return {col.name: getattr(row, col.name) for col in row.__table__.columns}
