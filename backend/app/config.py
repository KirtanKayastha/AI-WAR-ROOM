from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "sqlite:///./warroom.db"
    simulation_seed: int = Field(42, ge=0, le=2147483647)
    simulation_speed: float = Field(1, ge=0.25, le=4)
    retention_days: int = Field(30, ge=1)
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    owner_password: SecretStr = SecretStr("")
    secure_cookies: bool = False

    @property
    def origins(self):
        return self.cors_origins.split(",")
