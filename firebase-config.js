// Firebase web config for optional cloud sync (see README → Cloud sync).
// These values identify the Firebase project; they are not secrets — access is enforced
// by firestore.rules (each Google account can only read/write users/{its uid}).
// Leave null to run local-only (the app behaves exactly as without sync).
window.FIREBASE_CONFIG = null;
// Example, from Firebase console → Project settings → Your apps → Web app → Config:
// window.FIREBASE_CONFIG = {
//   apiKey: '…',
//   authDomain: '<project-id>.firebaseapp.com',
//   projectId: '<project-id>',
//   appId: '…'
// };
