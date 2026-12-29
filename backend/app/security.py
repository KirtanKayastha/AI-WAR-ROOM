import secrets
import time
from hashlib import scrypt, sha256
from typing import Literal

from fastapi import HTTPException
from pydantic import Field
from sqlalchemy import delete

from .database import SessionToken, User
from .scenarios import Payload


class Login(Payload):
    name: str = Field("demo", pattern=r"^[a-zA-Z0-9_-]{1,48}$")
    password: str = Field("", max_length=200)


class NewUser(Login):
    role: Literal["Operator", "Viewer"]


def password_hash(password, salt=None):
    if len(password) < 10:
        raise HTTPException(422, "Use at least 10 characters.")
    salt = salt or secrets.token_hex(16)
    return (
        salt
        + "."
        + scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1).hex()
    )


def bootstrap(db, settings):
    owner = settings.owner_password.get_secret_value()
    if owner and not db.get(User, "owner"):
        db.add(User(name="owner", role="Owner", password=password_hash(owner)))
    if not db.get(User, "demo"):
        db.add(User(name="demo", role="Owner", password=""))


def identity(user):
    return {"name": user.name, "role": user.role}


def login(db, body, settings, response):
    user = db.get(User, body.name)
    demo = not db.get(User, "owner")
    if (
        not user
        or (demo and body.name != "demo")
        or (
            not demo
            and (
                body.name == "demo"
                or len(body.password) < 10
                or not secrets.compare_digest(
                    user.password,
                    password_hash(body.password, user.password.split(".")[0]),
                )
            )
        )
    ):
        raise HTTPException(401, "Sign in with a local account.")
    token = secrets.token_urlsafe(32)
    db.execute(delete(SessionToken).where(SessionToken.expires < time.time()))
    db.add(
        SessionToken(user=user.name, digest=digest(token), expires=time.time() + 43200)
    )
    response.set_cookie(
        "warroom",
        token,
        max_age=43200,
        httponly=True,
        samesite="strict",
        secure=settings.secure_cookies,
    )
    return identity(user)


def digest(value):
    return sha256(value.encode()).hexdigest()


def authenticate(db, cookies):
    session = db.get(SessionToken, digest(cookies.get("warroom", "")))
    if (
        not session
        or session.expires < time.time()
        or (session.user == "demo" and db.get(User, "owner"))
    ):
        raise HTTPException(401, "Session expired")
    return db.get(User, session.user)
