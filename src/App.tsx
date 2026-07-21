import React, { useState, useEffect, useRef, useCallback } from "react";
import { Mic, MicOff, Loader2, Volume2, VolumeX, Keyboard, Send, Trash2, Settings, MessageSquare, X, Sparkles } from "lucide-react";
import { getZoyaResponse, getZoyaAudio, resetZoyaSession } from "./services/geminiService";
import { processCommand } from "./services/commandService";
import { LiveSessionManager } from "./services/liveService";
import Visualizer from "./components/Visualizer";
import PermissionModal from "./components/PermissionModal";
import { playPCM } from "./utils/audioUtils";
import { getAppConfig, saveAppConfig } from "./utils/config";
import { motion, AnimatePresence } from "motion/react";

type AppState = "idle" | "listening" | "processing" | "speaking";

interface ChatMessage {
  id: string;
  sender: "user" | "zoya";
  text: string;
}

declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

export default function App() {
  const [appState, setAppState] = useState<AppState>("idle");
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = localStorage.getItem("zoya_chat_history");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        console.error("Failed to parse chat history", e);
      }
    }
    return [];
  });
  const messagesRef = useRef(messages);

  useEffect(() => {
    messagesRef.current = messages;
    localStorage.setItem("zoya_chat_history", JSON.stringify(messages));
  }, [messages]);

  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    if (liveSessionRef.current) {
      liveSessionRef.current.isMuted = isMuted;
    }
  }, [isMuted]);

  // Customizable settings states
  const [config, setConfig] = useState(() => getAppConfig());
  const [botNameInput, setBotNameInput] = useState(config.botName);
  const [userNameInput, setUserNameInput] = useState(config.userName);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showChatHistoryOverlay, setShowChatHistoryOverlay] = useState(true);

  const [showTextInput, setShowTextInput] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [isSessionActive, setIsSessionActive] = useState(false);

  const liveSessionRef = useRef<LiveSessionManager | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, appState, showChatHistoryOverlay]);

  const handleTextCommand = useCallback(async (finalTranscript: string) => {
    if (!finalTranscript.trim()) {
      setAppState("idle");
      return;
    }

    setMessages((prev) => [...prev, { id: Date.now().toString(), sender: "user", text: finalTranscript }]);
    
    // If live session is active, send text through it
    if (isSessionActive && liveSessionRef.current) {
      liveSessionRef.current.sendText(finalTranscript);
      return;
    }

    setAppState("processing");

    // 1. Check for browser commands
    const commandResult = processCommand(finalTranscript);

    let responseText = "";

    if (commandResult.isBrowserAction) {
      responseText = commandResult.action;
      setMessages((prev) => [...prev, { id: Date.now().toString() + "-z", sender: "zoya", text: responseText }]);
      
      if (!isMuted) {
        setAppState("speaking");
        const audioBase64 = await getZoyaAudio(responseText);
        if (audioBase64) {
          await playPCM(audioBase64);
        }
      }

      setAppState("idle");

      setTimeout(() => {
        if (commandResult.url) {
          window.open(commandResult.url, "_blank");
        }
      }, 1500);
    } else {
      // 2. General Chit-Chat via Gemini
      responseText = await getZoyaResponse(finalTranscript, messagesRef.current);
      setMessages((prev) => [...prev, { id: Date.now().toString() + "-z", sender: "zoya", text: responseText }]);
      
      if (!isMuted) {
        setAppState("speaking");
        const audioBase64 = await getZoyaAudio(responseText);
        if (audioBase64) {
          await playPCM(audioBase64);
        }
      }
      setAppState("idle");
    }
  }, [isMuted, isSessionActive]);

  useEffect(() => {
    return () => {
      if (liveSessionRef.current) {
        liveSessionRef.current.stop();
      }
    };
  }, []);

  const toggleListening = async () => {
    if (isSessionActive) {
      setIsSessionActive(false);
      if (liveSessionRef.current) {
        liveSessionRef.current.stop();
        liveSessionRef.current = null;
      }
      setAppState("idle");
      resetZoyaSession();
    } else {
      try {
        setIsSessionActive(true);
        resetZoyaSession();
        
        const session = new LiveSessionManager();
        session.isMuted = isMuted;
        liveSessionRef.current = session;
        
        session.onStateChange = (state) => {
          setAppState(state);
        };
        
        session.onMessage = (sender, text) => {
          setMessages((prev) => [...prev, { id: Date.now().toString() + "-" + sender, sender, text }]);
        };
        
        session.onCommand = (url) => {
          setTimeout(() => {
            window.open(url, "_blank");
          }, 1000);
        };

        // Pass messages history for dynamic context retention!
        await session.start(messagesRef.current);
      } catch (e) {
        console.error("Failed to start session", e);
        setShowPermissionModal(true);
        setIsSessionActive(false);
        setAppState("idle");
      }
    }
  };

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!textInput.trim()) return;
    
    handleTextCommand(textInput);
    setTextInput("");
    setShowTextInput(false);
  };

  return (
    <div className="h-[100dvh] w-screen bg-[#030608] text-white flex flex-col items-center justify-between font-sans relative overflow-hidden m-0 p-0">
      {showPermissionModal && (
        <PermissionModal 
          onClose={() => setShowPermissionModal(false)} 
        />
      )}

      {/* Cinematic Background Gradients */}
      <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute top-[-25%] left-[-15%] w-[60%] h-[60%] bg-violet-900/15 blur-[150px] rounded-full animate-pulse" />
        <div className="absolute bottom-[-25%] right-[-15%] w-[60%] h-[60%] bg-cyan-900/15 blur-[150px] rounded-full animate-pulse" />
      </div>

      {/* Header */}
      <header className="absolute top-0 left-0 w-full flex justify-between items-center z-20 shrink-0 px-6 py-4 md:px-12 md:py-6 bg-black/30 backdrop-blur-md border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-violet-600 to-cyan-500 flex items-center justify-center font-bold text-sm text-white shadow-lg shadow-violet-500/20 select-none">
            {config.botName[0].toUpperCase()}
          </div>
          <div>
            <h1 className="text-base md:text-lg font-bold tracking-wide text-white leading-tight">{config.botName}</h1>
            <p className="text-[10px] text-cyan-400 font-mono tracking-wider uppercase opacity-80">Customized for {config.userName}</p>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {/* Chat Panel Toggle */}
          <button
            onClick={() => setShowChatHistoryOverlay(!showChatHistoryOverlay)}
            className={`p-2 rounded-full transition-all duration-300 border ${
              showChatHistoryOverlay 
                ? "bg-violet-500/20 text-violet-300 border-violet-500/30 shadow-inner" 
                : "bg-white/5 text-white/70 hover:bg-white/10 border-white/10"
            }`}
            title="Toggle Transcript Overlay"
          >
            <MessageSquare size={18} />
          </button>

          {/* Settings Toggle */}
          <button
            onClick={() => {
              setBotNameInput(config.botName);
              setUserNameInput(config.userName);
              setShowSettingsModal(true);
            }}
            className="p-2 rounded-full bg-white/5 text-white/70 hover:bg-white/10 transition-colors border border-white/10"
            title="AI Profile Settings"
          >
            <Settings size={18} />
          </button>

          {/* Clear History Button */}
          {messages.length > 0 && (
            <button
              onClick={() => {
                if (confirm("क्या आप सच में चैट इतिहास को हटाना चाहते हैं?")) {
                  setMessages([]);
                  resetZoyaSession();
                }
              }}
              className="p-2 rounded-full bg-white/5 hover:bg-red-500/20 text-white/70 hover:text-red-400 transition-colors border border-white/10"
              title="Clear Session History"
            >
              <Trash2 size={18} />
            </button>
          )}

          {/* Mute/Unmute Toggle */}
          <button
            onClick={() => setIsMuted(!isMuted)}
            className={`p-2 rounded-full border transition-colors ${
              isMuted
                ? "bg-red-500/10 text-red-400 border-red-500/20"
                : "bg-white/5 text-white/70 hover:bg-white/10 border-white/10"
            }`}
            title={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted ? (
              <VolumeX size={18} />
            ) : (
              <Volume2 size={18} />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Pane - Split Visualizer & Chat Overlay */}
      <main className="absolute inset-0 flex flex-col lg:flex-row items-center justify-between w-full h-full z-10 overflow-hidden pt-24 pb-28 px-4 md:px-12 pointer-events-none">
        
        {/* Left Side: Futuristic Visualizer HUD */}
        <div className="flex-1 w-full lg:w-[55%] h-full flex flex-col justify-between relative py-4 pointer-events-none">
          {/* Status Overlay Pill */}
          <div className="flex justify-between items-center w-full px-4 z-10">
            <div className="h-8">
              <AnimatePresence mode="wait">
                {appState === "processing" && (
                  <motion.div
                    key="processing"
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    className="flex items-center gap-2 text-cyan-400 text-xs md:text-sm font-semibold bg-cyan-500/10 px-3 py-1.5 rounded-full border border-cyan-500/20 shadow-lg backdrop-blur-md"
                  >
                    <Loader2 size={13} className="animate-spin text-cyan-400" />
                    <span>{config.botName} is processing...</span>
                  </motion.div>
                )}
                {appState === "speaking" && (
                  <motion.div
                    key="speaking"
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    className="flex items-center gap-2 text-pink-400 text-xs md:text-sm font-semibold bg-pink-500/10 px-3 py-1.5 rounded-full border border-pink-500/20 shadow-lg backdrop-blur-md"
                  >
                    <Volume2 size={13} className="animate-pulse text-pink-400" />
                    <span>{config.botName} is speaking...</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <div className="h-8 flex justify-end">
              <AnimatePresence mode="wait">
                {appState === "listening" && (
                  <motion.div
                    key="listening"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    className="flex items-center gap-2 text-violet-400 text-xs md:text-sm font-semibold bg-violet-500/10 px-3 py-1.5 rounded-full border border-violet-500/20 shadow-lg backdrop-blur-md"
                  >
                    <div className="w-2.5 h-2.5 rounded-full bg-violet-400 animate-ping" />
                    <span>Listening...</span>
                  </motion.div>
                )}
                {appState === "idle" && (
                  <motion.div
                    key="idle"
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 20 }}
                    className="flex items-center gap-2 text-cyan-500/80 text-xs font-mono tracking-widest uppercase bg-cyan-950/20 px-3 py-1.5 rounded-full border border-cyan-500/10 backdrop-blur-md"
                  >
                    <div className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                    <span>HUD System Idle</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Center Space: Visualizer HUD */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
            <Visualizer state={appState} botName={config.botName} />
          </div>

          {/* Spacer bottom */}
          <div />
        </div>

        {/* Right Side: Glassmorphic Persistent Chat Transcript overlay */}
        <AnimatePresence>
          {showChatHistoryOverlay && (
            <motion.div
              initial={{ opacity: 0, x: 50, scale: 0.95 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 50, scale: 0.95 }}
              transition={{ type: "spring", damping: 25, stiffness: 125 }}
              className="w-full lg:w-[460px] h-[50dvh] lg:h-full flex flex-col bg-black/40 border border-white/10 rounded-2xl backdrop-blur-xl z-10 pointer-events-auto shadow-[0_0_50px_rgba(0,0,0,0.8)] overflow-hidden"
            >
              {/* Chat Title bar */}
              <div className="flex items-center justify-between border-b border-white/5 px-4 py-3 bg-white/5 select-none shrink-0">
                <div className="flex items-center gap-2">
                  <Sparkles size={14} className="text-violet-400 animate-pulse" />
                  <span className="text-xs font-bold font-mono tracking-widest text-violet-300 uppercase">
                    Session Records ({config.botName})
                  </span>
                </div>
                <button
                  onClick={() => setShowChatHistoryOverlay(false)}
                  className="p-1 rounded-full hover:bg-white/10 text-white/50 transition-colors lg:hidden"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Message History Scroller */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hide">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6 opacity-45">
                    <MessageSquare size={36} className="mb-2 text-white/30" />
                    <p className="text-xs font-mono tracking-wider">No active dialogs</p>
                    <p className="text-[11px] mt-1.5 leading-relaxed max-w-xs">
                      Start speaking using <strong>Start Session</strong> or tap the keyboard icon below to type a prompt.
                    </p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isUser = msg.sender === "user";
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col max-w-[85%] ${isUser ? "ml-auto items-end" : "mr-auto items-start"}`}
                      >
                        <div className="flex items-center gap-1.5 mb-1 opacity-60">
                          <span className="text-[10px] font-bold font-mono tracking-wider uppercase">
                            {isUser ? config.userName : config.botName}
                          </span>
                        </div>
                        <div
                          className={`px-3.5 py-2 rounded-2xl text-sm leading-relaxed border shadow-md whitespace-pre-wrap selection:bg-white/20 break-words ${
                            isUser
                              ? "bg-gradient-to-br from-violet-600 to-indigo-600 text-white border-violet-500/30 rounded-tr-none"
                              : "bg-white/5 text-white/95 border-white/10 rounded-tl-none"
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Controls / Inputs Footer */}
      <footer className="absolute bottom-0 left-0 w-full flex flex-col items-center justify-center pb-6 md:pb-8 z-20 shrink-0 gap-4 bg-gradient-to-t from-black/60 to-transparent pt-6">
        <AnimatePresence>
          {showTextInput && (
            <motion.form 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              onSubmit={handleTextSubmit}
              className="w-full max-w-md flex items-center gap-2 bg-black/60 border border-white/15 rounded-full p-1.5 pl-4 backdrop-blur-md shadow-2xl pointer-events-auto"
            >
              <input 
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={`Type a message to ${config.botName}...`}
                className="flex-1 bg-transparent border-none outline-none text-white placeholder:text-white/30 text-sm focus:ring-0"
                autoFocus
              />
              <button 
                type="submit"
                disabled={!textInput.trim() || appState === "processing"}
                className="p-2.5 rounded-full bg-violet-600 text-white hover:bg-violet-500 disabled:opacity-40 disabled:hover:bg-violet-600 transition-all shadow-md shadow-violet-600/20"
              >
                <Send size={15} />
              </button>
            </motion.form>
          )}
        </AnimatePresence>

        <div className="flex items-center gap-4 pointer-events-auto">
          {/* Main Voice Activation Button */}
          <button
            onClick={toggleListening}
            className={`
              group relative flex items-center gap-3 px-8 py-3.5 rounded-full font-semibold tracking-wide transition-all duration-300 shadow-2xl border
              ${
                isSessionActive
                  ? "bg-red-500/20 text-red-400 border-red-500/40 hover:bg-red-500/30"
                  : "bg-white text-black border-white hover:bg-white/90 hover:scale-105"
              }
            `}
          >
            {isSessionActive ? (
              <>
                <MicOff size={19} className="animate-pulse" />
                <span>Stop Voice Session</span>
              </>
            ) : (
              <>
                <Mic size={19} className="group-hover:animate-bounce" />
                <span>Start Voice Session</span>
              </>
            )}
          </button>
          
          {/* Keyboard input toggle */}
          {!isSessionActive && (
            <button
              onClick={() => setShowTextInput(!showTextInput)}
              className={`p-3.5 rounded-full border transition-all shadow-2xl ${
                showTextInput 
                  ? "bg-violet-500/20 text-violet-300 border-violet-500/30" 
                  : "bg-white/5 border-white/10 hover:bg-white/10 text-white/70"
              }`}
              title="Type message"
            >
              <Keyboard size={19} />
            </button>
          )}
        </div>
      </footer>

      {/* Assistant Personalization Settings Modal */}
      <AnimatePresence>
        {showSettingsModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md pointer-events-auto"
          >
            <motion.div
              initial={{ scale: 0.94, y: 15 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 15 }}
              className="relative w-full max-w-md bg-[#0b0e11] border border-white/15 rounded-3xl overflow-hidden shadow-[0_0_80px_rgba(139,92,246,0.3)] flex flex-col"
            >
              {/* Header */}
              <div className="flex justify-between items-center px-6 py-4 border-b border-white/10 bg-white/5 select-none">
                <div className="flex items-center gap-2">
                  <Settings className="text-violet-400" size={18} />
                  <h3 className="text-base font-bold tracking-wide text-white">Profile Customization</h3>
                </div>
                <button
                  onClick={() => setShowSettingsModal(false)}
                  className="p-1 rounded-full hover:bg-white/10 text-white/60 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Fields Content */}
              <div className="p-6 space-y-5 max-h-[75dvh] overflow-y-auto scrollbar-hide">
                
                {/* Inputs */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-mono font-bold text-violet-300 tracking-wider uppercase mb-1.5">
                      Assistant's Name (असिस्टेंट का नाम)
                    </label>
                    <input
                      type="text"
                      value={botNameInput}
                      onChange={(e) => setBotNameInput(e.target.value)}
                      placeholder="e.g. Zoya, Jarvis, Alexa"
                      className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500 focus:bg-white/10 transition-all font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono font-bold text-violet-300 tracking-wider uppercase mb-1.5">
                      User Name (आपका नाम)
                    </label>
                    <input
                      type="text"
                      value={userNameInput}
                      onChange={(e) => setUserNameInput(e.target.value)}
                      placeholder="e.g. Munish"
                      className="w-full bg-white/5 border border-white/15 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500 focus:bg-white/10 transition-all font-mono"
                    />
                  </div>
                </div>

                {/* Munish (मुनीश) Bio Details confirmation (always enabled) */}
                <div className="bg-gradient-to-br from-violet-950/40 to-cyan-950/30 border border-violet-500/25 rounded-2xl p-4 space-y-2.5 shadow-inner">
                  <div className="flex items-center gap-2 text-violet-300">
                    <Sparkles size={14} className="text-violet-400 animate-pulse" />
                    <span className="text-[11px] font-bold font-mono tracking-wider uppercase">Munish's Identity Enabled</span>
                  </div>
                  <p className="text-xs text-white/70 leading-relaxed">
                    यह असिस्टेंट <strong>मुनीश (Munish)</strong> की टेक-प्रोफ़ाइल और गाँव के युवा कोडिंग स्टार की उपलब्धियों के लिए विशेष रूप से ऑप्टिमाइज़्ड है। जब भी कोई मुनीश के सोशल मीडिया या कांटेक्ट डिटेल्स माँगेगा, असिस्टेंट पूरे आदर-सत्कार के साथ जानकारी प्रदान करेगा।
                  </p>
                  
                  {/* Informational specs */}
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[10px] font-mono text-white/50">
                    <div className="flex items-center gap-1 bg-black/20 px-2 py-1.5 rounded-lg border border-white/5">
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
                      <span>Tech Project Expert</span>
                    </div>
                    <div className="flex items-center gap-1 bg-black/20 px-2 py-1.5 rounded-lg border border-white/5">
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                      <span>Village Tech Hero</span>
                    </div>
                  </div>
                </div>

                {/* Info Tip */}
                <p className="text-[10px] text-white/40 leading-relaxed font-mono">
                  * प्रोफाइल अपडेट होने के तुरंत बाद असिस्टेंट नए नाम और टोन के अनुसार बात करना शुरू कर देगा।
                </p>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-white/10 bg-white/5 flex justify-end gap-3 shrink-0 select-none">
                <button
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white/60 hover:text-white hover:bg-white/5 transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    const finalBot = botNameInput.trim() || "Zoya";
                    const finalUser = userNameInput.trim() || "Munish";
                    saveAppConfig(finalBot, finalUser);
                    setConfig({ botName: finalBot, userName: finalUser });
                    resetZoyaSession();
                    setShowSettingsModal(false);
                    
                    // Add automatic systemic updated message
                    setMessages((prev) => [
                      ...prev,
                      {
                        id: "sys-" + Date.now(),
                        sender: "zoya",
                        text: `Suno ${finalUser}! Hamne updates apply kar diye hain. Ab se mera naam "${finalBot}" hai. Main aapki madad karne ke liye bilkul taiyaar hoon! 😊`
                      }
                    ]);
                  }}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-600/20 transition-all"
                >
                  Save Changes
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
