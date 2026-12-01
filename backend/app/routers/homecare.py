from fastapi import APIRouter

from app.models.enums import Disease
from app.schemas.homecare import HomeCareSection
from app.services.homecare import get_homecare_sections

router = APIRouter(prefix="/homecare", tags=["homecare"])


@router.get("", response_model=list[HomeCareSection])
async def list_homecare_sections(disease: Disease = Disease.dengue) -> list[HomeCareSection]:
    return get_homecare_sections(disease)
