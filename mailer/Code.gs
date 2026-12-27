// Sends SmartLift's "forgot password" email from the project's own Gmail.
// Runs at Google, not on our server. How to set it up: README.md in this folder.

// No link anywhere: Gmail disables links in spam, and a code can be read there and typed.
// 1234-5678 and not 1234 5678, because inside Hebrew text a space would show the two halves in the wrong order
const LETTERS = {
  he: {
    subject: "הקוד שלך ל-SmartLift",
    text: (code) => `הקוד שלך לבחירת סיסמה חדשה ב-SmartLift:\n\n${code}\n\nהקלד אותו במסך שבו ביקשת אותו. הוא עובד במשך 30 דקות.\n\nאל תמסור את הקוד לאף אחד. לא ביקשת אותו? אפשר להתעלם מהמייל הזה, והסיסמה שלך לא תשתנה.`,
  },
  en: {
    subject: "Your SmartLift code",
    text: (code) => `Your code to choose a new SmartLift password:\n\n${code}\n\nType it on the screen where you asked for it. It works for 30 minutes.\n\nDon't give this code to anyone. Didn't ask for it? You can ignore this email, and your password won't change.`,
  },
};

// Our server calls this
function doPost(event) {
  const { secret, email, code, language } = JSON.parse(event.postData.contents);
  // Kept in the script's settings and not here, because this file is public
  const expected = PropertiesService.getScriptProperties().getProperty("MAIL_SECRET");
  if (!expected || secret !== expected) return answer("refused");
  // One address only, and exactly 8 digits, so nothing else can get into the letter
  if (!/^[^\s,;<>]+@[^\s,;<>]+$/.test(email) || !/^[0-9]{8}$/.test(code)) return answer("refused");
  send(email, code, language);
  return answer("sent");
}

function send(email, code, language) {
  const letter = language === "en" ? LETTERS.en : LETTERS.he;
  MailApp.sendEmail({ to: email, name: "SmartLift", subject: letter.subject, body: letter.text(`${code.slice(0, 4)}-${code.slice(4)}`) });
}

function answer(text) {
  return ContentService.createTextOutput(text);
}

// Run it by hand once: Google asks for permission, and the letter arrives in this account's own mailbox
function sendTest() {
  send(Session.getEffectiveUser().getEmail(), "12345678", "he");
  console.log("Emails left today: " + MailApp.getRemainingDailyQuota());
}
