// Sends SmartLift's "forgot password" email from the project's own Gmail.
// Runs at Google, not on our server. How to set it up: README.md in this folder.

// Written here and not received, so the link can only ever lead to our site
const SITE = "https://smartlift-vt9d.onrender.com";

const LETTERS = {
  he: {
    subject: "סיסמה חדשה ל-SmartLift",
    text: (link) => `ביקשת לבחור סיסמה חדשה ל-SmartLift. הקישור עובד במשך 30 דקות:\n\n${link}\n\nלא ביקשת? אפשר להתעלם מהמייל הזה, והסיסמה שלך לא תשתנה.`,
  },
  en: {
    subject: "A new password for SmartLift",
    text: (link) => `You asked to choose a new password for SmartLift. The link works for 30 minutes:\n\n${link}\n\nDidn't ask for this? You can ignore this email, and your password won't change.`,
  },
};

// Our server calls this
function doPost(event) {
  const { secret, email, token, language } = JSON.parse(event.postData.contents);
  // Kept in the script's settings and not here, because this file is public
  const expected = PropertiesService.getScriptProperties().getProperty("MAIL_SECRET");
  if (!expected || secret !== expected) return answer("refused");
  // One address only, and a token in the exact shape our server makes, so nothing else can get into the letter
  if (!/^[^\s,;<>]+@[^\s,;<>]+$/.test(email) || !/^[\w-]{43}$/.test(token)) return answer("refused");
  send(email, token, language);
  return answer("sent");
}

function send(email, token, language) {
  const letter = LETTERS[language] || LETTERS.he;
  // After the #, so the secret part never reaches a server's log
  MailApp.sendEmail({ to: email, name: "SmartLift", subject: letter.subject, body: letter.text(`${SITE}/reset#${token}`) });
}

function answer(text) {
  return ContentService.createTextOutput(text);
}

// Run it by hand once: Google asks for permission, and the letter arrives in this account's own mailbox
function sendTest() {
  send(Session.getEffectiveUser().getEmail(), "x".repeat(43), "he");
  console.log("Emails left today: " + MailApp.getRemainingDailyQuota());
}
