from alembic import context
from app.database import Base, database
from app.config import Settings

with database(Settings().database_url).kw["bind"].connect() as conn:
    context.configure(connection=conn, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()
