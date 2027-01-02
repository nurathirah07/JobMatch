from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

KUALA_LUMPUR = ZoneInfo("Asia/Kuala_Lumpur")


def today() -> date:
    """Today's date for the user, in Malaysia time (the roadmap counts dates in Asia/Kuala_Lumpur)."""
    return datetime.now(KUALA_LUMPUR).date()


def malaysian_day(moment: datetime) -> date:
    """The Malaysian date of a stored moment. SQLite hands back naive datetimes; they were stored in UTC."""
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(KUALA_LUMPUR).date()
