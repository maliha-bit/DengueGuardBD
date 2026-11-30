from typing import Any

from pydantic import model_validator

from app.schemas.common import CamelModel, LocalizedText, loc


class HotlineInfo(CamelModel):
    number: str
    label: LocalizedText


class EmergencyHospital(CamelModel):
    hospital_id: str
    name: LocalizedText
    phone: str
    address: LocalizedText
    division_id: str
    district_id: str
    location: list[float]

    @model_validator(mode="before")
    @classmethod
    def _assemble(cls, obj: Any) -> Any:
        if hasattr(obj, "name_en"):
            return {
                "hospital_id": obj.id,
                "name": loc(obj, "name"),
                "phone": obj.phone,
                "address": loc(obj, "address"),
                "division_id": obj.division_id,
                "district_id": obj.district_id,
                "location": [obj.lat, obj.lng],
            }
        return obj


class EmergencyInfo(CamelModel):
    hotlines: list[HotlineInfo]
    hospitals: list[EmergencyHospital]
