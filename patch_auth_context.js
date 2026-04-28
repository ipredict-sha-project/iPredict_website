const fs = require('fs');
const path = './src/context/AuthContext.jsx';
let content = fs.readFileSync(path, 'utf-8');

// We want to add toggleTwoFactorAuth to AuthProvider
const toggleFn = `
  const toggleTwoFactorAuth = async (enabled) => {
    if (!currentUser || !currentUser.uid) throw new Error("No user logged in");
    const userRef = ref(database, \`users/\${currentUser.uid}\`);
    await update(userRef, {
      loginOtpEnabled: enabled,
      _syncOrigin: 'web',
      updatedBy: 'user',
      updatedAt: Math.floor(Date.now() / 1000)
    });
    
    // Also log this change
    const fromAudit = await import('../utils/auditLogger.js').catch(() => {});
    if (fromAudit && fromAudit.logActivity) {
      fromAudit.logActivity(currentUser.uid, currentUser.email, 'TOGGLE_2FA', { enabled });
    }
    
    // update local state
    setCurrentUser(prev => ({ ...prev, loginOtpEnabled: enabled }));
    return true;
  };
`;

// Insert the fn before the return statement of AuthProvider
if (!content.includes('toggleTwoFactorAuth')) {
  // Find the return statement inside AuthProvider
  const returnIndex = content.lastIndexOf('return (');
  if (returnIndex !== -1) {
    content = content.slice(0, returnIndex) + toggleFn + content.slice(returnIndex);
    
    // add it to the returned object
    content = content.replace('logout,', 'logout,\n    toggleTwoFactorAuth,');
    content = content.replace('sendResetPasswordLink,', 'sendResetPasswordLink,\n    toggleTwoFactorAuth,');
    
    fs.writeFileSync(path, content);
    console.log("AuthContext patched with toggleTwoFactorAuth.");
  } else {
    console.log("Could not find return statement in AuthProvider");
  }
} else {
  console.log("Already patched.");
}
