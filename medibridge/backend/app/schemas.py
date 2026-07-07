"""API request schemas (module-level so FastAPI can resolve annotations)."""
from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    patient_id: str
    session_id: str | None = None
    messages: list[dict] = Field(min_length=1)


class TriageRequest(BaseModel):
    symptoms: list[str]
    age: int = 30
    history: list[str] = []
    duration_hours: float = 0


class LabRequest(BaseModel):
    values: dict[str, float]


class VitalsRequest(BaseModel):
    spo2: float | None = None
    heart_rate: float | None = None
    systolic_bp: float | None = None
    temperature_c: float | None = None
    fainted_today: bool = False
    history: list[str] = []


class ConsentRequest(BaseModel):
    consent_type: str  # "image_ai" | "telemedicine"
    granted: bool = True


class ConfirmLabRequest(BaseModel):
    patient_id: str
    session_id: str | None = None
    values: dict[str, float]


class ConfirmPrescriptionRequest(BaseModel):
    patient_id: str
    session_id: str | None = None
    medicine_names: list[str] = Field(min_length=1)


class DonorRegisterRequest(BaseModel):
    display_name: str
    blood_group: str
    area: str
    phone: str


class DonorSearchRequest(BaseModel):
    blood_group: str
    area: str
    max_km: float = 60


class TelemedicineRequest(BaseModel):
    patient_id: str
    record_sharing_consented: bool = False


class RegisterRequest(BaseModel):
    username: str
    password: str
    role: str = "patient"
    name: str = ""
    age: float | None = None
    phone: str = ""
    email: str = ""
    address: str = ""


class LoginRequest(BaseModel):
    username: str
    password: str


class DonorRegisterRequest(BaseModel):
    blood_group: str
    area: str
    available: bool = True


class DonorMatchRequest(BaseModel):
    needed_group: str
    area: str | None = None


class ConfirmLabValuesRequest(BaseModel):
    values: dict[str, float]


class ConfirmPrescriptionRequest(BaseModel):
    medicines: list[dict]
