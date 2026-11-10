from datetime import timedelta

# The center works Sunday to Thursday (Python: Monday is 0, Friday 4, Saturday 5).
WEEKEND = {4, 5}


def add_working_days(start, days: int):
    """The moment `days` working days after `start`, at the same time of day."""
    current = start
    remaining = days
    while remaining > 0:
        current += timedelta(days=1)
        if current.weekday() not in WEEKEND:
            remaining -= 1
    return current
