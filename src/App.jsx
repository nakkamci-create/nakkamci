import React, { useState, useEffect, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  onSnapshot, 
  query,
  updateDoc,
  arrayUnion,
  arrayRemove,
  getDoc,
  deleteDoc
} from 'firebase/firestore';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken } from 'firebase/auth';
import { 
  ChevronLeft, 
  ChevronRight, 
  User, 
  Calendar as CalendarIcon, 
  CheckCircle2,
  Flower2,
  AlertCircle,
  RefreshCcw,
  Loader2,
  Share2,
  Copy,
  Trash2,
  Star
} from 'lucide-react';

// Firebase Configuration (User provided)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const artifactId = typeof __app_id !== 'undefined' ? __app_id : 'meet-calendar-v1';

const KAKAO_JS_KEY = import.meta.env.VITE_KAKAO_JS_KEY; // 제공된 네이티브 앱 키를 JS 키로 사용

const App = () => {
  const [user, setUser] = useState(null);
  const [userName, setUserName] = useState(localStorage.getItem('meet_user_name') || '');
  const [isNameSet, setIsNameSet] = useState(!!localStorage.getItem('meet_user_name'));
  const [currentDate, setCurrentDate] = useState(new Date());
  const [availability, setAvailability] = useState({});
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [shareSuccess, setShareSuccess] = useState(false);
  const [selectedUserFilter, setSelectedUserFilter] = useState(null);

  const stringToColor = (str) => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const h = Math.abs(hash) % 360;
    return `hsl(${h}, 75%, 60%)`;
  };

  const allUsers = Array.from(new Set(Object.values(availability).flat())).sort();

  // 1. Firebase Auth Setup
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof window.__initial_auth_token !== 'undefined' && window.__initial_auth_token) {
          try {
            await signInWithCustomToken(auth, window.__initial_auth_token);
          } catch (tokenError) {
            console.warn("Custom token mismatch, falling back to anonymous auth.");
            await signInAnonymously(auth);
          }
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) {
        console.error("Auth error:", error);
        setErrorMsg('인증 서비스 연결에 실패했습니다.');
        setLoading(false);
      }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (currUser) => {
      setUser(currUser);
    });
    return () => unsubscribe();
  }, []);

  // 2. Real-time Data Sync
  useEffect(() => {
    if (!user) return;

    setLoading(true);
    const timeoutId = setTimeout(() => {
      setLoading(false);
    }, 5000);

    const colRef = collection(db, 'artifacts', artifactId, 'public', 'data', 'schedules');
    const q = query(colRef);
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = {};
      snapshot.forEach((doc) => {
        data[doc.id] = doc.data().users || [];
      });
      setAvailability(data);
      setLoading(false);
      clearTimeout(timeoutId);
    }, (error) => {
      console.error("Firestore error:", error);
      setErrorMsg('데이터베이스 접근 권한 설정을 확인해주세요.');
      setLoading(false);
      clearTimeout(timeoutId);
    });

    return () => {
      unsubscribe();
      clearTimeout(timeoutId);
    };
  }, [user]);

  // 3. Kakao SDK Load
  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://t1.kakaocdn.net/kakao_js_sdk/2.7.0/kakao.min.js';
    script.async = true;
    script.onload = () => {
      if (window.Kakao && !window.Kakao.isInitialized()) {
        window.Kakao.init(KAKAO_JS_KEY);
      }
    };
    document.head.appendChild(script);
  }, []);

  const daysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = (year, month) => new Date(year, month, 1).getDay();

  const handlePrevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  };

  const toggleAvailability = async (dateKey) => {
    if (!userName || !user) return;

    const currentUsers = availability[dateKey] || [];
    const isAvailable = currentUsers.includes(userName);
    const updatedUsers = isAvailable 
      ? currentUsers.filter(name => name !== userName)
      : [...currentUsers, userName];

    setAvailability(prev => ({ ...prev, [dateKey]: updatedUsers }));

    const docRef = doc(db, 'artifacts', artifactId, 'public', 'data', 'schedules', dateKey);
    try {
      const docSnap = await getDoc(docRef);
      if (!docSnap.exists()) {
        await setDoc(docRef, { users: [userName] });
      } else {
        await updateDoc(docRef, {
          users: isAvailable ? arrayRemove(userName) : arrayUnion(userName)
        });
      }
    } catch (error) {
      console.error("Firestore update error:", error);
      setErrorMsg('데이터 저장에 실패했습니다.');
      setAvailability(prev => ({ ...prev, [dateKey]: currentUsers }));
      setTimeout(() => setErrorMsg(''), 3000);
    }
  };

  const shareKakao = () => {
    if (window.Kakao) {
      window.Kakao.Share.sendDefault({
        objectType: 'feed',
        content: {
          title: '🌸 Cherry Meet - 우리 언제 만날까?',
          description: `${userName}님이 만남 일정을 공유했습니다. 되는 날짜를 골라주세요!`,
          imageUrl: 'https://images.unsplash.com/photo-1522383225653-ed111181a951?auto=format&fit=crop&q=80&w=1000',
          link: {
            mobileWebUrl: window.location.href,
            webUrl: window.location.href,
          },
        },
        buttons: [
          {
            title: '일정 확인하기',
            link: {
              mobileWebUrl: window.location.href,
              webUrl: window.location.href,
            },
          },
        ],
      });
    } else {
      copyLink();
    }
  };

  const copyLink = () => {
    navigator.clipboard.writeText(window.location.href).then(() => {
      setShareSuccess(true);
      setTimeout(() => setShareSuccess(false), 2000);
    });
  };

  const saveName = () => {
    if (userName.trim()) {
      localStorage.setItem('meet_user_name', userName.trim());
      setIsNameSet(true);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('정말 모든 일정을 초기화하시겠습니까?\\n(이 작업은 되돌릴 수 없습니다.)')) return;
    
    setLoading(true);
    try {
      const keys = Object.keys(availability);
      const deletePromises = keys.map(dateKey => {
        const docRef = doc(db, 'artifacts', artifactId, 'public', 'data', 'schedules', dateKey);
        return deleteDoc(docRef);
      });
      await Promise.all(deletePromises);
      setAvailability({});
      setSelectedUserFilter(null);
    } catch (error) {
      console.error("Firestore reset error:", error);
      setErrorMsg('초기화에 실패했습니다.');
      setTimeout(() => setErrorMsg(''), 3000);
    } finally {
      setLoading(false);
    }
  };

  const renderCalendar = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const totalDays = daysInMonth(year, month);
    const startDay = firstDayOfMonth(year, month);
    const days = [];

    for (let i = 0; i < startDay; i++) {
      days.push(<div key={`empty-${i}`} className="h-20 md:h-32 border border-pink-50 bg-pink-50/5"></div>);
    }

    for (let d = 1; d <= totalDays; d++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const usersAtDate = availability[dateKey] || [];
      const amISelected = usersAtDate.includes(userName);
      
      const isFilteredOut = selectedUserFilter && !usersAtDate.includes(selectedUserFilter);

      days.push(
        <div 
          key={d} 
          onClick={() => toggleAvailability(dateKey)}
          className={`h-20 md:h-32 border p-1 md:p-2 cursor-pointer transition-all relative overflow-hidden
            ${isFilteredOut ? 'bg-gray-50 opacity-40 border-gray-100' : 
              amISelected ? 'bg-pink-100 shadow-inner border-pink-100' : 'hover:bg-pink-50 bg-white border-pink-100'}
          `}
        >
          <div className="flex justify-between items-start">
            <span className={`text-sm font-bold ${isFilteredOut ? 'text-gray-300' : amISelected ? 'text-pink-600' : 'text-gray-400'}`}>
              {d}
            </span>
            {usersAtDate.length >= 2 && !isFilteredOut && (
              <Star size={14} className="text-yellow-400 fill-yellow-400 drop-shadow-sm animate-pulse" />
            )}
          </div>
          <div className="mt-1 space-y-1 overflow-y-auto h-[calc(100%-1.5rem)] no-scrollbar">
            {usersAtDate.map((name, idx) => {
              const isTagFilteredOut = selectedUserFilter && name !== selectedUserFilter;
              return (
                <div 
                  key={idx} 
                  style={{ backgroundColor: stringToColor(name) }}
                  className={`text-[9px] md:text-xs px-2 py-0.5 rounded-full truncate text-white shadow-sm animate-in fade-in zoom-in duration-300 ${isTagFilteredOut ? 'opacity-30' : 'opacity-100 font-bold'}`}
                >
                  {name}
                </div>
              );
            })}
          </div>
          {amISelected && !isFilteredOut && (
            <div className="absolute -bottom-1 -right-1 opacity-20">
              <Flower2 className="text-pink-400 w-5 h-5 rotate-12" />
            </div>
          )}
        </div>
      );
    }
    return days;
  };

  if (!isNameSet) {
    return (
      <div className="min-h-screen bg-[#FFF5F7] flex items-center justify-center p-4">
        <div className="bg-white p-8 md:p-10 rounded-[2.5rem] shadow-2xl w-full max-w-md border-t-[12px] border-pink-300 text-center">
          <div className="flex justify-center mb-6">
            <div className="bg-pink-100 p-5 rounded-full animate-bounce text-pink-500">
              <Flower2 size={48} />
            </div>
          </div>
          <h1 className="text-3xl font-black text-gray-800 mb-2 italic">Cherry Meet</h1>
          <p className="text-pink-400 font-medium mb-8 text-sm">약속 잡기 좋은 날을 선택해주세요!</p>
          <div className="space-y-4">
            <input 
              type="text" 
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveName()}
              placeholder="본인의 이름을 입력하세요"
              className="w-full px-6 py-4 border-2 border-pink-50 rounded-2xl focus:border-pink-300 bg-pink-50/30 outline-none transition-all placeholder:text-pink-200 text-center font-bold"
            />
            <button 
              onClick={saveName}
              disabled={!userName.trim()}
              className="w-full bg-pink-400 hover:bg-pink-500 text-white font-black py-4 rounded-2xl transition-all shadow-lg hover:shadow-pink-200 disabled:opacity-30"
            >
              입장하기
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFF5F7] text-gray-800 font-sans selection:bg-pink-200">
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-md border-b border-pink-100 px-4 md:px-6 py-3 md:py-4">
        <div className="max-w-5xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-2">
            <div className="bg-pink-400 p-2 rounded-xl text-white">
              <CalendarIcon size={20} />
            </div>
            <h1 className="font-black text-pink-600 text-lg hidden sm:block">Cherry Meet</h1>
          </div>
          <div className="flex items-center gap-2 md:gap-4">
            <div className="bg-white border border-pink-100 px-3 md:px-4 py-2 rounded-xl text-pink-700 text-sm font-bold shadow-sm flex items-center gap-2">
              <div className={`w-2.5 h-2.5 rounded-full ${user ? 'bg-green-400 animate-pulse' : 'bg-red-400'}`}></div>
              <span className="max-w-[100px] truncate">{userName} 님</span>
            </div>
            <button 
              onClick={() => setIsNameSet(false)} 
              className="p-2 text-gray-400 hover:text-pink-500 transition-colors"
              title="이름 바꾸기"
            >
              <RefreshCcw size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto mt-4 md:mt-8 px-2 md:px-4">
        {errorMsg && (
          <div className="mb-4 bg-red-50 border border-red-100 text-red-500 p-4 rounded-2xl flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
            <AlertCircle size={20} className="shrink-0 mt-0.5" />
            <div className="text-xs md:text-sm">
              <p className="font-bold">연결 알림</p>
              <p className="opacity-80">{errorMsg}</p>
            </div>
          </div>
        )}

        {allUsers.length > 0 && (
          <div className="mb-4 bg-white/80 backdrop-blur-sm p-4 rounded-[1.5rem] md:rounded-[2rem] shadow-sm border border-pink-100 flex flex-col md:flex-row items-center gap-3">
            <span className="text-sm font-bold text-gray-500 whitespace-nowrap">참여중인 친구들:</span>
            <div className="flex flex-wrap gap-2 justify-center md:justify-start">
              <button 
                onClick={() => setSelectedUserFilter(null)}
                className={`px-3 py-1.5 text-[10px] md:text-xs rounded-full font-bold transition-all shadow-sm ${!selectedUserFilter ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}
              >
                전체보기
              </button>
              {allUsers.map(name => (
                <button
                  key={name}
                  onClick={() => setSelectedUserFilter(name === selectedUserFilter ? null : name)}
                  style={{ backgroundColor: stringToColor(name) }}
                  className={`px-3 py-1.5 text-[10px] md:text-xs rounded-full font-bold transition-all text-white shadow-sm ${name === selectedUserFilter ? 'ring-2 ring-offset-2 ring-gray-400 scale-105' : 'opacity-80 hover:opacity-100'}`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white rounded-[1.5rem] md:rounded-[2.5rem] shadow-xl border border-white overflow-hidden relative">
          <div className="p-6 md:p-8 bg-gradient-to-r from-pink-400 to-pink-300 text-white flex justify-between items-center">
            <button onClick={handlePrevMonth} className="p-2 hover:bg-white/20 rounded-xl transition-all">
              <ChevronLeft size={24} />
            </button>
            <div className="text-center">
              <h2 className="text-xl md:text-2xl font-black">{currentDate.getFullYear()}년 {currentDate.getMonth() + 1}월</h2>
            </div>
            <button onClick={handleNextMonth} className="p-2 hover:bg-white/20 rounded-xl transition-all">
              <ChevronRight size={24} />
            </button>
          </div>

          <div className="grid grid-cols-7 border-b border-pink-50 bg-pink-50/30">
            {['일', '월', '화', '수', '목', '금', '토'].map((day, i) => (
              <div key={day} className={`text-center py-3 text-[10px] md:text-xs font-black tracking-widest ${i === 0 ? 'text-pink-400' : i === 6 ? 'text-blue-300' : 'text-gray-400'}`}>
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 bg-white min-h-[300px]">
            {loading ? (
              <div className="col-span-7 flex flex-col items-center justify-center text-pink-300 gap-4 py-24">
                <Loader2 className="animate-spin w-12 h-12" />
                <p className="font-bold animate-pulse text-sm">서버에서 일정을 가져오고 있습니다...</p>
              </div>
            ) : (
              renderCalendar()
            )}
          </div>
        </div>

        <div className="mt-6 md:mt-8 flex flex-col md:flex-row gap-4 items-stretch">
          <div className="flex-1 bg-white/60 backdrop-blur-sm p-4 md:p-6 rounded-[1.5rem] md:rounded-[2rem] border border-white shadow-sm flex flex-col sm:flex-row justify-between items-center gap-4">
            <div className="flex flex-wrap justify-center gap-4 text-[10px] md:text-xs font-bold text-gray-500">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 bg-white border border-pink-100 rounded"></div>
                <span>미선택 날짜</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 bg-pink-100 border border-pink-200 rounded"></div>
                <span>내가 선택한 날짜</span>
              </div>
              <div className="flex items-center gap-1">
                <Star size={14} className="text-yellow-400 fill-yellow-400" />
                <span>2명 이상</span>
              </div>
            </div>
            <p className="text-[10px] md:text-xs text-pink-400 font-bold flex items-center gap-1 bg-pink-50 px-3 py-1.5 rounded-full">
              <CheckCircle2 size={14} /> 실시간 동기화 중
            </p>
          </div>

          {/* Action Section */}
          <div className="flex gap-2">
            <button 
              onClick={handleReset}
              className="flex-1 md:flex-none bg-white hover:bg-red-50 text-red-500 font-bold py-4 px-3 md:px-5 rounded-[1.5rem] md:rounded-[2rem] shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap border border-red-100"
            >
              <Trash2 size={18} />
              <span className="text-sm">초기화</span>
            </button>
            <button 
              onClick={shareKakao}
              className="flex-1 md:flex-none bg-[#FEE500] hover:bg-[#FADA0A] text-[#3c1e1e] font-bold py-4 px-6 rounded-[1.5rem] md:rounded-[2rem] shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Share2 size={18} />
              <span className="text-sm">카톡 공유</span>
            </button>
            <button 
              onClick={copyLink}
              className={`flex-1 md:flex-none ${shareSuccess ? 'bg-green-500 text-white' : 'bg-pink-400 hover:bg-pink-500 text-white'} font-bold py-4 px-6 rounded-[1.5rem] md:rounded-[2rem] shadow-sm transition-all flex items-center justify-center gap-2 whitespace-nowrap`}
            >
              {shareSuccess ? <CheckCircle2 size={18} /> : <Copy size={18} />}
              <span className="text-sm">{shareSuccess ? '복사 완료' : '링크 복사'}</span>
            </button>
          </div>
        </div>
      </main>

      <footer className="text-center mt-12 mb-8 text-pink-200 text-[10px] font-bold tracking-widest uppercase">
        <p>Cherry Meet • Spring Schedule Coordinator</p>
      </footer>

      <style>{`
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        @keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }
        .animate-in { animation: fade-in 0.3s ease-out; }
      `}</style>
    </div>
  );
};

export default App;
