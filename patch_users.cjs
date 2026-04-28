const fs = require('fs');
const filePath = 'src/Components/Users/Users.jsx';
let content = fs.readFileSync(filePath, 'utf8');

// Update StatusBadge parameter
if (!content.includes('isOnline}') && content.includes('function StatusBadge')) {
  // Add isOnline to StatusBadge props
  content = content.replace(
    /function StatusBadge\(\{ status, pendingVerification = false \}\) \{/g,
    "function StatusBadge({ status, isOnline, pendingVerification = false }) {"
  );
  
  // Replace the badge logic
  content = content.replace(
    /const normalized = String\(status \|\| ""\)\.toLowerCase\(\);\n  const isActive = normalized === "active";/,
    "const normalized = String(status || '').toLowerCase();\n  const isAccountActive = normalized === 'active';\n  const isActuallyOnline = isOnline === true;"
  );
  
  // Replace the badge UI
  const badgeRegex = /return \(\n    <span[^>]*>.*?<\/span>\n  \);/s;
  if(badgeRegex.test(content)) {
      content = content.replace(
          badgeRegex,
          `return (
    <span
      className={\`inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold transition-colors shadow-sm \${
        isAccountActive
          ? isActuallyOnline 
             ? "bg-emerald-50 text-emerald-700 border border-emerald-200" 
             : "bg-slate-50 text-slate-600 border border-slate-200"
          : "bg-red-50 text-red-600 border border-red-200"
      }\`}
    >
      <span
        className={\`w-2 h-2 rounded-full shadow-sm \${
          isAccountActive
            ? isActuallyOnline 
               ? "bg-emerald-500 animate-pulse" 
               : "bg-slate-400"
            : "bg-red-500"
        }\`}
      ></span>
      {isAccountActive ? (isActuallyOnline ? "Online (متصل)" : "Offline (غير متصل)") : "Disabled (معطل)"}
    </span>
  );`
      );
  }

  // Update where StatusBadge is called (in the Table and in User Details)
  // Search for: <StatusBadge status={user.status} pendingVerification={user.verificationPending} />
  content = content.replace(
    /<StatusBadge\s+status=\{user\.status\}\s+pendingVerification=\{user\.verificationPending\}\s*\/>/g,
    "<StatusBadge status={user.status} isOnline={user.isOnline} pendingVerification={user.verificationPending} />"
  );
  content = content.replace(
    /<StatusBadge\s+status=\{selectedUser\.status\}\s+pendingVerification=\{selectedUser\.verificationPending\}\s*\/>/g,
    "<StatusBadge status={selectedUser.status} isOnline={selectedUser.isOnline} pendingVerification={selectedUser.verificationPending} />"
  );

  fs.writeFileSync(filePath, content);
  console.log("Users.jsx status badge patched for Online Presence.");
} else {
  console.log("Users.jsx already has isOnline in StatusBadge.");
}
