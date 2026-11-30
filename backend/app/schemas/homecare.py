from datetime import date

from app.schemas.common import CamelModel, LocalizedText


class HomeCareItem(CamelModel):
    key: str
    text: LocalizedText


class HomeCareSection(CamelModel):
    key: str
    title: LocalizedText
    intro: LocalizedText
    items: list[HomeCareItem]
    source: LocalizedText
    reviewed_date: date
