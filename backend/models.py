from datetime import date
from typing import Annotated, Literal
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

Number = Annotated[float, Field(ge=0, le=1_000_000, allow_inf_nan=False)]
Count = Annotated[int, Field(ge=0, le=100_000)]
Label = Annotated[str, Field(min_length=1, max_length=160)]

class Document(BaseModel):
    model_config = ConfigDict(extra='allow')

class Exercise(Document):
    id: Label | None = None
    name: Label
    group: Label
    subgroup: str = ''
    equipment: str = ''
    family: str = ''
    mode: Literal['total','dumbbell','unilateral','smith','body','weighted','assisted','duration','loaded_duration','cardio'] = 'total'
    secondary: list[str] = Field(default_factory=list, max_length=30)
    aliases: list[str] = Field(default_factory=list, max_length=30)
    image: str | None = Field(default=None,max_length=512_000,pattern=r"^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$")
    barWeight: Number | None = None
    archived: bool = False

class Set(Document):
    id: Label
    weight: Number | None = None
    reps: Count | None = None
    rightWeight: Number | None = None
    rightReps: Count | None = None
    duration: Number | None = None
    distance: Number | None = None
    speed: Number | None = None
    resistance: Number | None = None
    incline: float | None = Field(default=None, ge=-100, le=100)
    rir: int | None = Field(default=None, ge=0, le=100)
    rpe: float | None = Field(default=None, ge=0, le=10)
    rest: Count | None = None
    done: bool = False
    type: str = 'Normal'
    side: str = 'Ambos'
    note: str = Field(default='',max_length=3000)

class WorkoutExercise(Document):
    id: Label
    exercise: Exercise
    sets: list[Set] = Field(max_length=150)
    rest: Count | None = None

    @model_validator(mode='after')
    def require_exercise_id(self):
        if not self.exercise.id:
            raise ValueError('Falta el identificador de ejercicio')
        return self

class Workout(Document):
    name: Label
    started: AwareDatetime
    ended: AwareDatetime | None = None
    restUntil: AwareDatetime | None = None
    bodyWeight: Number | None = None
    rating: int | None = Field(default=None, ge=1, le=5)
    notes: str = Field(default='', max_length=5000)
    exercises: list[WorkoutExercise] = Field(default_factory=list, max_length=100)

    @model_validator(mode='after')
    def check_duration(self):
        if self.ended and self.ended < self.started:
            raise ValueError('La fecha final precede a la fecha inicial')
        return self

class RoutineExercise(Document):
    exerciseId: Label
    sets: int = Field(default=3, ge=1, le=100)
    reps: Count = 10
    maxReps: Count | None = None
    weight: Number | None = None
    rir: Count | None = None
    rest: Count = 90

class Routine(Document):
    name: Label
    exercises: list[RoutineExercise] = Field(default_factory=list,max_length=100)
    days: list[Annotated[int,Field(ge=0,le=6)]] = Field(default_factory=list,max_length=7)
    archived: bool = False

class Update(BaseModel):
    revision: int = Field(ge=0)
    operation: str | None = Field(default=None,pattern=r'^[a-f0-9-]{36}$')
    data: dict

class Credentials(BaseModel):
    username: str = Field(min_length=1,max_length=80)
    password: str = Field(min_length=1,max_length=256)
    code: str = Field(default='',max_length=256)

class PasswordChange(BaseModel):
    current: str = Field(min_length=1,max_length=256)
    password: str = Field(min_length=12,max_length=256)


class Measurement(Document):
    date: date
    values: dict[str, Number | None] = Field(default_factory=dict,max_length=60)
    notes: str = Field(default='',max_length=5000)
    estimated: bool = False

class Schedule(Document):
    date: date
    routineId: Label | None = None

GoalValue = Annotated[float, Field(ge=-1_000_000, le=1_000_000, allow_inf_nan=False)]

class Goal(Document):
    name: Label
    metric: Literal['weight','strength','load','reps','frequency','sessions','sets','volume','measure','duration','distance']
    date: date
    due: date | Literal[''] | None = None
    start: GoalValue
    target: GoalValue
    current: GoalValue = 0
    manual: bool = False
    notes: str = Field(default='',max_length=5000)

class Preferences(Document):
    appName: str = Field(default='FORGE',max_length=24)
    accent: str = Field(default='#b9f45d',pattern=r'^#[a-fA-F0-9]{6}$')
    theme: Literal['dark','light','contrast','amoled','crimson','electric','titanium','cyber'] = 'dark'
    timezone: str = 'Europe/Madrid'
    firstDay: Literal['Lunes','Domingo'] = 'Lunes'
    units: Literal['kg','lb'] = 'kg'
    formula: Literal['Epley','Brzycki'] = 'Epley'
    rest: int = Field(default=90,ge=0,le=3600)
    weekly: int = Field(default=4,ge=1,le=50)
    warmups: bool = False
    trendThreshold: float = Field(default=5,ge=1,le=50)
    trendSamples: int = Field(default=3,ge=3,le=12)
    muscleGoals: dict[str,Count] = Field(default_factory=dict,max_length=30)

class UsernameChange(BaseModel):
    username: str = Field(min_length=1,max_length=80)
