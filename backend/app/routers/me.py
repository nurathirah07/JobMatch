from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db import get_db
from app.deps import get_current_user
from app.models import User
from app.schemas import ProfileIn, UserOut

router = APIRouter(tags=["me"])

DEMO_UNDELETABLE = "The demo account cannot be deleted."


@router.get("/me", response_model=UserOut)
def read_me(user: User = Depends(get_current_user)) -> User:
    return user


@router.put("/me", response_model=UserOut)
def update_me(body: ProfileIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> User:
    user.name = body.name
    user.target_role = body.target_role
    user.key_skills = body.key_skills
    db.commit()
    db.refresh(user)
    return user


@router.delete("/me", status_code=204)
def delete_me(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Response:
    """Deletes the account; the foreign keys' ON DELETE CASCADE removes every row it owns (NFR-05)."""
    demo_email = get_settings().demo_email.strip().casefold()
    if demo_email and user.email.casefold() == demo_email:
        raise HTTPException(status_code=403, detail=DEMO_UNDELETABLE)
    db.delete(user)
    db.commit()
    return Response(status_code=204)
