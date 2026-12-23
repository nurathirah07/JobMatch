from datetime import date, datetime
from zoneinfo import ZoneInfo

KUALA_LUMPUR = ZoneInfo("Asia/Kuala_Lumpur")


def today() -> date:
    """Today's date for the user, in Malaysia time (the roadmap counts dates in Asia/Kuala_Lumpur)."""
    return datetime.now(KUALA_LUMPUR).date()
