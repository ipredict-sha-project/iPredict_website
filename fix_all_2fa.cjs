const fs = require('fs');

// Fix AuthContext.jsx
const authPath = './src/context/AuthContext.jsx';
let authContent = fs.readFileSync(authPath, 'utf-8');

if (!authContent.includes('toggleTwoFactorAuth')) {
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
    
    setCurrentUser(prev => ({ ...prev, loginOtpEnabled: enabled }));
    return true;
  };

  const value = {`;
  
  authContent = authContent.replace('  const value = {', toggleFn);
  authContent = authContent.replace('    logout,', '    logout,\n    toggleTwoFactorAuth,');
  fs.writeFileSync(authPath, authContent);
  console.log('Patched AuthContext.jsx');
}

// Fix Settings.jsx
const setPath = './src/Components/Settings/Settings.jsx';
let setContent = fs.readFileSync(setPath, 'utf-8');

if (!setContent.includes('toggleTwoFactorAuth,')) {
  setContent = setContent.replace(
    'currentUser,',
    'currentUser,\n    toggleTwoFactorAuth,'
  );
  fs.writeFileSync(setPath, setContent);
  console.log('Patched Settings.jsx');
}
