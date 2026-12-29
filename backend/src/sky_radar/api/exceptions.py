class TLEFetchError(Exception):
    def __init__(self, group: str, detail: str = ""):
        self.group = group
        self.detail = detail
        super().__init__(f"Failed to fetch TLE group '{group}': {detail}")
