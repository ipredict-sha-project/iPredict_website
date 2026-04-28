const fs = require('fs');

const rulesPath = 'firebase.database.rules.json';
const rulesData = {
  "rules": {
    "isAdmin": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": false
      }
    },
    "users": {
      "$uid": {
        // Users can only read their own profile, UNLESS they are Super Admin or Admin
        ".read": "auth != null && (auth.uid === $uid || root.child('users').child(auth.uid).child('role').val() === 'Super Admin' || root.child('users').child(auth.uid).child('role').val() === 'Admin')",
        // Only Super Admin can write, or the user themselves (if not changing role)
        ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Super Admin' || (auth.uid === $uid && !newData.child('role').exists()))",
        "role": {
          ".write": "auth != null && root.child('users').child(auth.uid).child('role').val() === 'Super Admin'"
        }
      }
    },
    "devices": {
      ".read": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')",
      ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')"
    },
    "sensors": {
      ".read": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')",
      ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')"
    },
    "alerts": {
      ".read": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')",
      ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')"
    },
    "incidents": {
      ".read": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')",
      ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')"
    },
    "activities": {
      // Only Super Admin can view audit logs or activities
      ".read": "auth != null && root.child('users').child(auth.uid).child('role').val() === 'Super Admin'",
      ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')"
    },
    "settings": {
      ".read": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')",
      ".write": "auth != null && (root.child('users').child(auth.uid).child('role').val() === 'Admin' || root.child('users').child(auth.uid).child('role').val() === 'Super Admin')"
    }
  }
};

fs.writeFileSync(rulesPath, JSON.stringify(rulesData, null, 2));
console.log("Firebase rules updated for better security.");
