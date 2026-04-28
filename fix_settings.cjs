const fs = require('fs');
const path = './src/Components/Settings/Settings.jsx';
let content = fs.readFileSync(path, 'utf-8');

// Add toggleTwoFactorAuth to useAuth destructuring
content = content.replace(
  /const \{ currentUser, updateProfile, enableTwoFactorAuth, disableTwoFactorAuth \} = useAuth\(\);/,
  'const { currentUser, updateProfile, toggleTwoFactorAuth, enableTwoFactorAuth, disableTwoFactorAuth } = useAuth();'
);
content = content.replace(
  /const \{ currentUser, updateProfile \} = useAuth\(\);/,
  'const { currentUser, updateProfile, toggleTwoFactorAuth } = useAuth();'
);

const regex = /\{\/\* Section: Two-Factor Authentication \*\/\}(.|\n)*?\{\/\* Section: Session & Devices \*\/\}/gm;

const newContent = `{/* Section: Two-Factor Authentication (Email) */}
        <section className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <SectionHeader
            icon={Shield}
            title="Two-Factor Authentication (2FA)"
            subtitle="Protect your admin account with an Email OTP code during login"
          />

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {currentUser?.loginOtpEnabled ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-5 h-5 text-orange-600" />
              )}
              <span className={\`text-sm font-semibold \${currentUser?.loginOtpEnabled ? "text-emerald-700" : "text-orange-700"}\`}>
                {currentUser?.loginOtpEnabled ? "2FA via Email is enabled" : "2FA via Email is disabled"}
              </span>
            </div>

            <div className="flex gap-2">
              {!currentUser?.loginOtpEnabled && (
                <button
                  onClick={async () => {
                    setTwoFactorBusyAction("start");
                    try {
                      if (toggleTwoFactorAuth) {
                        await toggleTwoFactorAuth(true);
                        setAccountMessage("2FA (Email OTP) enabled successfully.");
                        setAccountMessageTone("success");
                      }
                    } catch (error) {
                      setAccountMessage(error.message);
                      setAccountMessageTone("error");
                    } finally {
                      setTwoFactorBusyAction(null);
                    }
                  }}
                  disabled={Boolean(twoFactorBusyAction)}
                  className="px-4 py-2 text-sm rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-60"
                >
                  {twoFactorBusyAction === "start" ? "Enabling..." : "Enable 2FA"}
                </button>
              )}

              {currentUser?.loginOtpEnabled && (
                <button
                  onClick={async () => {
                    setTwoFactorBusyAction("disable");
                    try {
                      if (toggleTwoFactorAuth) {
                        await toggleTwoFactorAuth(false);
                        setAccountMessage("2FA (Email OTP) disabled successfully.");
                        setAccountMessageTone("success");
                      }
                    } catch (error) {
                      setAccountMessage(error.message);
                      setAccountMessageTone("error");
                    } finally {
                      setTwoFactorBusyAction(null);
                    }
                  }}
                  disabled={Boolean(twoFactorBusyAction)}
                  className="px-4 py-2 text-sm rounded-lg border border-red-200 text-red-700 hover:bg-red-50 font-medium disabled:opacity-60"
                >
                  {twoFactorBusyAction === "disable" ? "Disabling..." : "Disable 2FA"}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Section: Session & Devices */}`;

content = content.replace(regex, newContent);
fs.writeFileSync(path, content);
console.log("Settings.jsx fixed for Email 2FA");
