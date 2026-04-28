const fs = require('fs');
const filePath = 'src/context/AuthContext.jsx';
let content = fs.readFileSync(filePath, 'utf8');

if (!content.includes('onDisconnect')) {
  // Add imports
  content = content.replace(
    "import { ref, get, set, remove } from 'firebase/database';",
    "import { ref, get, set, remove, onDisconnect, serverTimestamp } from 'firebase/database';"
  );

  // Into onAuthStateChanged
  content = content.replace(
    "if (!user) {",
    `if (!user) {\n        // Turn offline if we had a user\n        if (auth.currentUser) {\n          set(ref(database, \`users/\${auth.currentUser.uid}/isOnline\`), false);\n          set(ref(database, \`users/\${auth.currentUser.uid}/lastActive\`), serverTimestamp());\n        }`
  );
  
  // Add presence logic for logged-in user
  content = content.replace(
      "setCurrentUser(userData);",
      `setCurrentUser(userData);\n\n            // Realtime Presence System\n            const userRef = ref(database, \`users/\${user.uid}\`);\n            const isOnlineRef = ref(database, \`users/\${user.uid}/isOnline\`);\n            const lastActiveRef = ref(database, \`users/\${user.uid}/lastActive\`);\n            \n            // When I disconnect, set false\n            onDisconnect(isOnlineRef).set(false);\n            onDisconnect(lastActiveRef).set(serverTimestamp());\n            \n            // Set me online now\n            set(isOnlineRef, true);\n            set(lastActiveRef, serverTimestamp());`
  );

  // In logout function!
  content = content.replace(
      "await signOut(auth);",
      "// Set offline explicitly before signing out\n    if (auth.currentUser) {\n      const uid = auth.currentUser.uid;\n      await set(ref(database, \`users/\${uid}/isOnline\`), false);\n      await set(ref(database, \`users/\${uid}/lastActive\`), serverTimestamp());\n    }\n    await signOut(auth);"
  );

  fs.writeFileSync(filePath, content);
  console.log("Presence added to AuthContext.");
} else {
  console.log("Presence already exists.");
}
