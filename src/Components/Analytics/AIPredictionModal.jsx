import React, { useState, useEffect } from 'react';
import { Brain, Activity, TrendingUp, AlertTriangle, X, CheckCircle, Clock } from 'lucide-react';

export default function AIPredictionModal({ device, onClose }) {
  const [analyzing, setAnalyzing] = useState(true);
  const [prediction, setPrediction] = useState(null);

  useEffect(() => {
    // Simulate AI calculation delay
    const timer = setTimeout(() => {
      setAnalyzing(false);
      // Fake AI Output based on device ID/Status logic
      setPrediction({
        failureProbability: Math.floor(Math.random() * 90) + 10,
        timeToFailure: `${Math.floor(Math.random() * 14) + 1} أيام`,
        factors: [
          { name: 'درجة الحرارة (Temperature)', impact: '45%', status: 'high' },
          { name: 'الاهتزاز (Vibration)', impact: '35%', status: 'high' },
          { name: 'عمر الماكينة (Lifecycle)', impact: '20%', status: 'medium' }
        ],
        recommendation: 'يُوصى بجدولة صيانة فورية لتزييت المحرك وخفض الأحمال خلال الـ 48 ساعة القادمة.'
      });
    }, 2500);
    return () => clearTimeout(timer);
  }, [device]);

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden border border-slate-200">
        <div className="flex items-center justify-between p-6 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-purple-100 flex items-center justify-center text-purple-600">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-800">محرك التوقع الذكي (AI Engine)</h2>
              <p className="text-sm text-slate-500">تحليل الموثوقية للجهاز #{device?.id?.substring(0,6) || 'N/A'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full text-slate-500 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-8">
          {analyzing ? (
            <div className="flex flex-col items-center justify-center py-12">
              <div className="relative">
                <Brain className="w-16 h-16 text-purple-200 animate-pulse" />
                <div className="absolute inset-0 border-4 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
              </div>
              <h3 className="mt-6 text-lg font-medium text-slate-700">جاري مسح وتحليل البيانات التاريخية...</h3>
              <p className="text-sm text-slate-400 mt-2">يتم استخدام نماذج (Machine Learning) لتوقع الأعطال</p>
            </div>
          ) : (
            <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
              {/* Top Metrics */}
              <div className="grid grid-cols-2 gap-4">
                <div className={`p-6 rounded-xl border ${prediction.failureProbability > 70 ? 'bg-red-50 border-red-100' : 'bg-orange-50 border-orange-100'}`}>
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle className={`w-5 h-5 ${prediction.failureProbability > 70 ? 'text-red-500' : 'text-orange-500'}`} />
                    <span className="font-semibold text-slate-700">احتمالية العطل (Failure Risk)</span>
                  </div>
                  <div className="flex items-end gap-2">
                    <span className={`text-4xl font-black ${prediction.failureProbability > 70 ? 'text-red-600' : 'text-orange-600'}`}>
                      {prediction.failureProbability}%
                    </span>
                  </div>
                </div>

                <div className="p-6 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="flex items-center gap-2 mb-2">
                    <Clock className="w-5 h-5 text-slate-500" />
                    <span className="font-semibold text-slate-700">العمر المتوقع المتبقي (RUL)</span>
                  </div>
                  <div className="flex items-end gap-2">
                    <span className="text-3xl font-black text-slate-800">{prediction.timeToFailure}</span>
                  </div>
                </div>
              </div>

              {/* AI Explainability */}
              <div>
                <h3 className="text-lg font-bold text-slate-800 mb-4 flex items-center gap-2">
                  <Activity className="w-5 h-5 text-purple-600" />
                  مسببات الخطر (Explainable AI)
                </h3>
                <div className="space-y-3">
                  {prediction.factors.map((factor, idx) => (
                    <div key={idx} className="flex items-center gap-4 bg-slate-50 p-4 rounded-lg border border-slate-100">
                      <div className="flex-1">
                        <div className="flex justify-between mb-1">
                          <span className="font-medium text-slate-700">{factor.name}</span>
                          <span className="font-bold text-slate-700">{factor.impact}</span>
                        </div>
                        <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                          <div 
                            className={`h-full ${factor.status === 'high' ? 'bg-red-500' : 'bg-orange-400'}`} 
                            style={{ width: factor.impact }}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recommendation */}
              <div className="bg-emerald-50 border border-emerald-100 rounded-lg p-4 flex items-start gap-3">
                <CheckCircle className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-bold text-emerald-800">توصية الذكاء الاصطناعي (AI Action):</h4>
                  <p className="text-emerald-700 mt-1">{prediction.recommendation}</p>
                </div>
              </div>
            </div>
          )}
        </div>
        
        {/* Footer */}
        {!analyzing && (
          <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-3">
            <button onClick={onClose} className="px-4 py-2 text-slate-600 font-medium hover:bg-slate-200 rounded-lg transition-colors">
              إغلاق
            </button>
            <button className="px-6 py-2 bg-purple-600 hover:bg-purple-700 text-white font-medium rounded-lg shadow-sm transition-all focus:ring-4 focus:ring-purple-100">
              إرسال أمر صيانة (Maintenance Ticket)
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
