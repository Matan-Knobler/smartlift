"""The shapes of what clients send and get back, one file per topic. Import from here: from schemas import UserPublic."""

from schemas.common import (
    Input,
    NO_NUL,
    QueryTime,
    TextInput,
)
from schemas.workouts import (
    Readiness,
    SetReps,
    SetWeight,
    StrengthLeftIn,
    Summary,
    SwapDone,
    TraineeSet,
    WorkoutDetail,
    WorkoutPlanIn,
    WorkoutSetCreate,
    WorkoutSetUpdate,
    WorkoutSummary,
    WorkoutUpdate,
    round_weight,
)
from schemas.injuries import (
    BodyArea,
    InjuryCreate,
    InjuryPublic,
)
from schemas.accounts import (
    AccountDelete,
    LoginRequest,
    NewPassword,
    PasswordChange,
    PasswordResetAsked,
    PasswordResetConfirm,
    PasswordResetRequest,
    SignUpCodeAsked, SignUpCodeRequest, UserCreate,
    UserPublic,
    refuse_common,
)
from schemas.exercises import (
    ExerciseDetail,
    ExerciseSummary,
)
from schemas.coaching import (
    CoachLinkCreate,
    CoachLinkPublic,
    CoachPublic,
    NoteIn,
    NotePublic,
    SharingIn,
)
from schemas.programs import (
    Alternative,
    DayDone,
    InjuryMark,
    PainReport,
    PlaceSwap,
    ProgramDayIn,
    ProgramDayPublic,
    ProgramExerciseIn,
    ProgramExercisePublic,
    ProgramIn,
    ProgramPublic,
    SwapIn,
    TemplateDayPublic,
    TemplateExercisePublic,
    TemplatePublic,
)
from schemas.profile import (
    Activity,
    BirthYear,
    Goal,
    MIN_AGE,
    NutritionTargets,
    CalorieCheck,
    CalorieReply,
    ProfileIn,
    ProfilePublic,
    ProfileSaved,
    Sex,
    WeighingIn,
    WeighingSaved,
    check_old_enough,
)
from schemas.goals import (
    BestLift,
    GoalsPublic,
    StrengthGoalIn,
    StrengthGoalPublic,
    StrengthProgress,
    WeightGoalIn,
    WeightGoalPublic,
)
from schemas.feel import (
    FeelAnswer,
    FeelAnswers,
    FeelQuestion,
    PendingFeel,
)
from schemas.food import (
    BarcodeProduct,
    FoodAmount,
    FoodEntryIn,
    FoodEntryPublic,
    FoodHabit,
    FoodPublic,
    FoodTogether,
    FoodUnit,
    Grams,
    NewUserFood,
    OwnFoodPublic,
    Unit,
    UserFoodIn,
    UserFoodPublic,
)
from schemas.suggestions import (
    Ready,
    RepRecord,
)
from schemas.progress import (
    CoachExerciseProgress,
    CoachProgressRow,
    ExerciseProgress,
    ProgressInjury,
    ProgressPoint,
    ProgressRecord,
    ProgressRow,
    ProgressSet,
    SmallLinePoint,
)
