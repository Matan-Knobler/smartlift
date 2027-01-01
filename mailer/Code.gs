// Sends SmartLift's emails (sign-up and forgot password) from the project's own Gmail.
// Runs at Google, not on our server. How to set it up: README.md in this folder.

// No link anywhere: Gmail disables links in spam, and a code can be read there and typed.
// 1234-5678 and not 1234 5678, because inside Hebrew text a space would show the two halves in the wrong order
// The letters our server may ask for: "reset" (also when it names none), "signup" and "exists"
const LETTERS = {
  he: {
    reset: {
      subject: "הקוד שלך ל-SmartLift",
      text: (code) => `הקוד שלך לבחירת סיסמה חדשה ב-SmartLift:\n\n${code}\n\nהקלד אותו במסך שבו ביקשת אותו. הוא עובד במשך 30 דקות.\n\nאל תמסור את הקוד לאף אחד. לא ביקשת אותו? אפשר להתעלם מהמייל הזה, והסיסמה שלך לא תשתנה.`,
    },
    signup: {
      subject: "הקוד לפתיחת חשבון ב-SmartLift",
      text: (code) => `הקוד שלך לפתיחת חשבון ב-SmartLift:\n\n${code}\n\nהקלד אותו במסך ההרשמה. הוא עובד במשך 30 דקות.\n\nאל תמסור את הקוד לאף אחד. לא נרשמת? אפשר להתעלם מהמייל הזה, ולא ייפתח חשבון.`,
    },
    exists: {
      subject: "כבר יש לך חשבון ב-SmartLift",
      text: () => `מישהו ניסה להירשם ל-SmartLift עם האימייל הזה, וכבר יש לו חשבון.\n\nאם זה אתה: חזור להתחברות, ואם שכחת את הסיסמה לחץ על "שכחתי סיסמה".\n\nאם זה לא אתה, אין צורך לעשות כלום. החשבון שלך לא השתנה.`,
    },
  },
  en: {
    reset: {
      subject: "Your SmartLift code",
      text: (code) => `Your code to choose a new SmartLift password:\n\n${code}\n\nType it on the screen where you asked for it. It works for 30 minutes.\n\nDon't give this code to anyone. Didn't ask for it? You can ignore this email, and your password won't change.`,
    },
    signup: {
      subject: "Your code to open a SmartLift account",
      text: (code) => `Your code to open a SmartLift account:\n\n${code}\n\nType it on the sign-up screen. It works for 30 minutes.\n\nDon't give this code to anyone. Didn't sign up? You can ignore this email, and no account will be opened.`,
    },
    exists: {
      subject: "You already have a SmartLift account",
      text: () => `Someone tried to sign up to SmartLift with this email, and it already has an account.\n\nIf it was you: go back to log in, and use "Forgot password" if you need to.\n\nIf it wasn't you, there is nothing to do. Your account hasn't changed.`,
    },
  },
};

// Our server calls this
function doPost(event) {
  const { secret, email, code, language, kind = "reset" } = JSON.parse(event.postData.contents);
  // Kept in the script's settings and not here, because this file is public
  const expected = PropertiesService.getScriptProperties().getProperty("MAIL_SECRET");
  if (!expected || secret !== expected) return answer("refused");
  // One address only, a known letter and exactly 8 digits, so nothing else can get into the letter
  if (!/^[^\s,;<>]+@[^\s,;<>]+$/.test(email) || !["reset", "signup", "exists"].includes(kind)) return answer("refused");
  if (kind !== "exists" && !/^[0-9]{8}$/.test(code)) return answer("refused");
  send(email, code, language, kind);
  return answer("sent");
}

function send(email, code, language, kind) {
  const letter = (language === "en" ? LETTERS.en : LETTERS.he)[kind];
  const shown = kind === "exists" ? "" : `${code.slice(0, 4)}-${code.slice(4)}`;
  MailApp.sendEmail({ to: email, name: "SmartLift", subject: letter.subject, body: letter.text(shown) });
}

function answer(text) {
  return ContentService.createTextOutput(text);
}

// Run it by hand once: Google asks for permission, and the letter arrives in this account's own mailbox
function sendTest() {
  send(Session.getEffectiveUser().getEmail(), "12345678", "he", "signup");
  console.log("Emails left today: " + MailApp.getRemainingDailyQuota());
}
