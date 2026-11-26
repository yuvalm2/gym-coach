// Firebase web config for optional cloud sync (see README → Cloud sync).
// These values identify the Firebase project; they are not secrets — access is enforced
// by firestore.rules (allowlisted Google accounts, each limited to users/{its uid}).
// Set to null to run local-only (the app behaves exactly as without sync).
window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDZ5o-eu0Y2oqXVTpfsvn360_MsJLp0EBQ',
  authDomain: 'gym-buddy-x.firebaseapp.com',
  projectId: 'gym-buddy-x',
  storageBucket: 'gym-buddy-x.firebasestorage.app',
  messagingSenderId: '518311125265',
  appId: '1:518311125265:web:62c303940865e08114ecb0'
};
