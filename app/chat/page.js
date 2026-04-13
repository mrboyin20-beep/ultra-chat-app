'use client';
import { useState, useEffect, useRef } from 'react';
import { auth, db } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where, onSnapshot, addDoc, doc, updateDoc, getDoc } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { FaSun, FaMoon, FaMicrophone, FaSmile, FaPaperPlane, FaSignOutAlt, FaCheckDouble, FaStop, FaReply, FaTrash, FaEdit, FaForward, FaThumbtack, FaArrowLeft, FaSearch, FaUserPlus } from 'react-icons/fa';
import EmojiPicker from 'emoji-picker-react';

export default function ChatPage() {
  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [newMessage, setNewMessage] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [darkMode, setDarkMode] = useState(true);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showMessageMenu, setShowMessageMenu] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [editMessage, setEditMessage] = useState(null);
  const [showForwardList, setShowForwardList] = useState(false);
  const [forwardMessage, setForwardMessage] = useState(null);
  const [flyingMessage, setFlyingMessage] = useState(null);
  const [particles, setParticles] = useState([]);
  const [isMobile, setIsMobile] = useState(false);
  const messagesEndRef = useRef(null);
  const router = useRouter();

  // Check if mobile device
  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Check if user is logged in - NO AUTO REDIRECT ON BACK
  useEffect(() => {
    if (!auth.currentUser) {
      router.push('/');
    }
  }, [router]);

  // Get all users - online first
  useEffect(() => {
    if (!auth.currentUser) return;
    const usersQuery = query(collection(db, 'users'), where('email', '!=', auth.currentUser.email));
    const unsubscribe = onSnapshot(usersQuery, (snapshot) => {
      const usersList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      usersList.sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
      setUsers(usersList);
    });
    return () => unsubscribe();
  }, []);

  // Get messages and mark as seen
  useEffect(() => {
    if (!selectedUser || !auth.currentUser) return;
    const messagesQuery = query(collection(db, 'messages'));
    const unsubscribe = onSnapshot(messagesQuery, async (snapshot) => {
      const allMessages = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      const filteredMessages = allMessages.filter(msg => 
        (msg.senderId === auth.currentUser.uid && msg.receiverId === selectedUser.id) ||
        (msg.senderId === selectedUser.id && msg.receiverId === auth.currentUser.uid)
      );
      filteredMessages.sort((a, b) => {
        const timeA = a.timestamp?.toDate?.() || new Date(0);
        const timeB = b.timestamp?.toDate?.() || new Date(0);
        return timeA - timeB;
      });
      setMessages(filteredMessages);

      const unreadMessages = filteredMessages.filter(msg => 
        msg.receiverId === auth.currentUser.uid && !msg.seen && !msg.deletedForEveryone
      );
      
      for (const msg of unreadMessages) {
        const msgRef = doc(db, 'messages', msg.id);
        await updateDoc(msgRef, { seen: true, seenAt: new Date() });
      }
    });
    return () => unsubscribe();
  }, [selectedUser]);

  // Get last message for user
  const getLastMessage = (userId) => {
    const userMessages = messages.filter(m => 
      (m.senderId === userId && m.receiverId === auth.currentUser?.uid) ||
      (m.senderId === auth.currentUser?.uid && m.receiverId === userId)
    );
    if (userMessages.length === 0) return "Tap to start chatting";
    const lastMsg = userMessages[userMessages.length - 1];
    if (lastMsg.deletedForEveryone) return "Message deleted";
    if (lastMsg.senderId === auth.currentUser?.uid) return `You: ${lastMsg.text}`;
    return lastMsg.text;
  };

  const getUnreadCount = (userId) => {
    return messages.filter(m => 
      m.senderId === userId && 
      m.receiverId === auth.currentUser?.uid && 
      !m.seen &&
      !m.deletedForEveryone
    ).length;
  };

  // SEND MESSAGE with FLYING ANIMATION
  const sendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedUser) return;

    const planeElement = document.getElementById('flying-plane');
    if (planeElement) {
      planeElement.style.animation = 'flyToTarget 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55) forwards';
    }

    const newParticles = Array.from({ length: 20 }, (_, i) => ({
      id: Date.now() + i,
      x: Math.random() * window.innerWidth,
      y: window.innerHeight - 100,
      size: Math.random() * 6 + 2,
      color: `hsl(${Math.random() * 360}, 100%, 60%)`,
      rotation: Math.random() * 360
    }));
    setParticles(newParticles);
    setTimeout(() => setParticles([]), 1000);

    let messageData = {
      text: newMessage,
      senderId: auth.currentUser.uid,
      receiverId: selectedUser.id,
      participants: [auth.currentUser.uid, selectedUser.id],
      timestamp: new Date(),
      seen: false,
      delivered: true,
      deletedForMe: [],
      deletedForEveryone: false,
      edited: false,
      replyTo: replyTo ? {
        messageId: replyTo.id,
        text: replyTo.text,
        senderName: replyTo.senderName
      } : null,
      pinned: false
    };

    await addDoc(collection(db, 'messages'), messageData);
    
    setReplyTo(null);
    setNewMessage('');
    setShowEmoji(false);
  };

  const handleEditMessage = async () => {
    if (!editMessage || !editMessage.newText.trim()) return;
    const messageRef = doc(db, 'messages', editMessage.id);
    await updateDoc(messageRef, {
      text: editMessage.newText,
      edited: true,
      editedAt: new Date()
    });
    setEditMessage(null);
    setShowMessageMenu(null);
  };

  const deleteForEveryone = async (messageId) => {
    const messageRef = doc(db, 'messages', messageId);
    await updateDoc(messageRef, {
      deletedForEveryone: true,
      text: "This message was deleted"
    });
    setShowMessageMenu(null);
  };

  const deleteForMe = async (messageId) => {
    const messageRef = doc(db, 'messages', messageId);
    const message = await getDoc(messageRef);
    const deletedForMe = message.data()?.deletedForMe || [];
    if (!deletedForMe.includes(auth.currentUser.uid)) {
      deletedForMe.push(auth.currentUser.uid);
      await updateDoc(messageRef, { deletedForMe: deletedForMe });
    }
    setShowMessageMenu(null);
  };

  const forwardMessageTo = async (targetUserId) => {
    if (!forwardMessage) return;
    await addDoc(collection(db, 'messages'), {
      text: `📨 Forwarded: ${forwardMessage.text}`,
      senderId: auth.currentUser.uid,
      receiverId: targetUserId,
      participants: [auth.currentUser.uid, targetUserId],
      timestamp: new Date(),
      seen: false,
      delivered: true,
      isForwarded: true,
      originalSender: forwardMessage.senderId
    });
    setForwardMessage(null);
    setShowForwardList(false);
    setShowMessageMenu(null);
  };

  const togglePinMessage = async (messageId, currentPinned) => {
    const messageRef = doc(db, 'messages', messageId);
    await updateDoc(messageRef, { pinned: !currentPinned });
    setShowMessageMenu(null);
  };

  const setReply = (message) => {
    setReplyTo({
      id: message.id,
      text: message.text,
      senderName: message.senderId === auth.currentUser.uid ? 'You' : (selectedUser?.username || selectedUser?.email?.split('@')[0])
    });
    setShowMessageMenu(null);
  };

  const addReaction = async (messageId, reaction) => {
    const messageRef = doc(db, 'messages', messageId);
    await updateDoc(messageRef, { reaction: reaction });
    setShowMessageMenu(null);
  };

  const handleLogout = async () => {
    if (auth.currentUser) {
      const userRef = doc(db, 'users', auth.currentUser.uid);
      await updateDoc(userRef, { online: false });
    }
    await signOut(auth);
    router.push('/');
  };

  const filteredUsers = users.filter(user => 
    (user.username || user.email).toLowerCase().includes(searchTerm.toLowerCase())
  );

  const onlineUsers = filteredUsers.filter(u => u.online);
  const offlineUsers = filteredUsers.filter(u => !u.online);

  if (!auth.currentUser) return null;

  const getTime = (timestamp) => {
    if (!timestamp) return 'Just now';
    const date = timestamp.toDate?.() || new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    if (diff < 24 * 60 * 60 * 1000) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const MessageStatus = ({ message }) => {
    if (message.senderId !== auth.currentUser.uid) return null;
    if (message.deletedForEveryone) return null;
    if (message.seen) {
      return <FaCheckDouble className="text-blue-400 text-xs ml-1" title="Seen" />;
    }
    return <FaCheckDouble className="text-gray-400 text-xs ml-1" title="Delivered" />;
  };

  const isDeletedForMe = (message) => {
    return message.deletedForMe?.includes(auth.currentUser.uid) || message.deletedForEveryone;
  };

  const messageVariants = {
    hidden: { opacity: 0, scale: 0, rotateY: -180, y: 100 },
    visible: (custom) => ({
      opacity: 1,
      scale: 1,
      rotateY: 0,
      y: 0,
      transition: { type: "spring", stiffness: 400, damping: 15, delay: custom * 0.03 }
    }),
    hover: { scale: 1.02, transition: { type: "spring", stiffness: 500 } },
    tap: { scale: 0.98 }
  };

  const flyingStyles = `
    @keyframes flyToTarget {
      0% { transform: translate(0, 0) rotate(0deg) scale(1); opacity: 1; }
      30% { transform: translate(-150px, -80px) rotate(15deg) scale(1.2); }
      70% { transform: translate(-300px, -150px) rotate(30deg) scale(0.8); }
      100% { transform: translate(-450px, -250px) rotate(45deg) scale(0); opacity: 0; }
    }
    @keyframes glow {
      0%, 100% { box-shadow: 0 0 5px rgba(168, 85, 247, 0.5); }
      50% { box-shadow: 0 0 20px rgba(168, 85, 247, 0.8); }
    }
    @keyframes shimmer {
      0% { background-position: -200% 0; }
      100% { background-position: 200% 0; }
    }
  `;

  return (
    <div className={`${darkMode ? 'dark' : ''} h-screen overflow-hidden`}>
      <style>{flyingStyles}</style>
      
      <div className="h-full flex bg-gradient-to-br from-gray-900 via-purple-900 to-black relative overflow-hidden">
        
        {/* Flying Paper Plane */}
        <div id="flying-plane" className="fixed z-50 pointer-events-none" style={{ display: 'none' }}>
          <div className="bg-gradient-to-r from-purple-500 to-pink-500 rounded-full p-3 shadow-2xl">
            <FaPaperPlane className="text-white text-2xl" />
          </div>
        </div>

        {/* Particles */}
        <AnimatePresence>
          {particles.map((particle) => (
            <motion.div
              key={particle.id}
              initial={{ x: particle.x, y: particle.y, scale: 0, rotate: 0 }}
              animate={{ y: -200, x: particle.x + (Math.random() - 0.5) * 200, scale: 1, rotate: particle.rotation * 2, opacity: 0 }}
              transition={{ duration: 1, ease: "easeOut" }}
              className="fixed z-50 pointer-events-none rounded-full"
              style={{ width: particle.size, height: particle.size, background: particle.color, boxShadow: `0 0 10px ${particle.color}` }}
            />
          ))}
        </AnimatePresence>

        {/* Forward Modal */}
        <AnimatePresence>
          {showForwardList && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
              <motion.div initial={{ scale: 0.5, rotateY: -90 }} animate={{ scale: 1, rotateY: 0 }} exit={{ scale: 0.5, rotateY: 90 }} className="bg-white/10 backdrop-blur-xl rounded-2xl p-4 w-80 max-h-96 overflow-y-auto border border-white/20">
                <h3 className="text-white font-semibold mb-3 text-center">Forward to...</h3>
                {users.filter(u => u.id !== selectedUser?.id).map((user, idx) => (
                  <motion.div key={user.id} initial={{ opacity: 0, x: -50 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.05 }} onClick={() => forwardMessageTo(user.id)} className="flex items-center gap-3 p-3 hover:bg-white/20 rounded-lg cursor-pointer">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center text-white">{user.username?.[0] || user.email?.[0] || '?'}</div>
                    <span className="text-white">{user.username || user.email?.split('@')[0]}</span>
                  </motion.div>
                ))}
                <button onClick={() => setShowForwardList(false)} className="w-full mt-2 p-2 bg-red-500/20 text-red-400 rounded-lg">Cancel</button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Edit Modal */}
        <AnimatePresence>
          {editMessage && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
              <motion.div initial={{ scale: 0.3, rotateX: -90 }} animate={{ scale: 1, rotateX: 0 }} exit={{ scale: 0.3, rotateX: 90 }} className="bg-white/10 backdrop-blur-xl rounded-2xl p-4 w-96 border border-white/20">
                <h3 className="text-white font-semibold mb-3">Edit Message</h3>
                <input type="text" value={editMessage.newText} onChange={(e) => setEditMessage({ ...editMessage, newText: e.target.value })} className="w-full bg-white/10 rounded-lg px-4 py-2 text-white mb-3 focus:outline-none focus:ring-2 focus:ring-purple-500" autoFocus />
                <div className="flex gap-2">
                  <button onClick={handleEditMessage} className="flex-1 bg-gradient-to-r from-purple-500 to-pink-500 text-white py-2 rounded-lg">Save</button>
                  <button onClick={() => setEditMessage(null)} className="flex-1 bg-white/10 text-white py-2 rounded-lg">Cancel</button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* DESKTOP VIEW - Sidebar + Chat */}
        {!isMobile && (
          <>
            {/* Sidebar */}
            <motion.div initial={{ x: -300, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 200 }} className="w-80 bg-white/5 backdrop-blur-xl border-r border-white/10 flex flex-col z-10">
              <div className="p-4 border-b border-white/10">
                <div className="flex items-center justify-between mb-4">
                  <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} className="flex items-center gap-2">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center">
                      <span className="text-white font-bold">{auth.currentUser.email?.[0]?.toUpperCase()}</span>
                    </div>
                    <div>
                      <h2 className="text-white font-semibold text-sm">{auth.currentUser.email?.split('@')[0]}</h2>
                      <p className="text-green-400 text-xs flex items-center gap-1"><span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />Online</p>
                    </div>
                  </motion.div>
                  <div className="flex gap-2">
                    <button onClick={() => setDarkMode(!darkMode)} className="p-2 bg-white/10 rounded-lg hover:bg-white/20">{darkMode ? <FaSun className="text-yellow-400" /> : <FaMoon className="text-white" />}</button>
                    <button onClick={handleLogout} className="p-2 bg-red-500/20 rounded-lg hover:bg-red-500/30"><FaSignOutAlt className="text-red-400" /></button>
                  </div>
                </div>
                <input type="text" placeholder="🔍 Search users..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full bg-white/10 rounded-lg px-4 py-2 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm" />
              </div>
              <div className="flex-1 overflow-y-auto">
                {filteredUsers.map((user, idx) => (
                  <motion.div key={user.id} custom={idx} initial={{ opacity: 0, x: -50 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: idx * 0.03 }} whileHover={{ scale: 1.02 }} onClick={() => setSelectedUser(user)} className={`flex items-center gap-3 p-3 cursor-pointer transition-all ${selectedUser?.id === user.id ? 'bg-white/20' : 'hover:bg-white/10'}`}>
                    <div className="relative">
                      <div className="w-12 h-12 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold text-lg">{user.username?.[0] || user.email?.[0] || '?'}</div>
                      {user.online && <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-black" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="text-white font-medium truncate">{user.username || user.email?.split('@')[0]}</h3>
                      <p className="text-gray-400 text-xs">{user.online ? '🟢 Online' : '⚫ Offline'}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </motion.div>

            {/* Chat Area Desktop */}
            <div className="flex-1 flex flex-col z-10">
              {selectedUser ? (
                <>
                  <div className="h-16 border-b border-white/10 flex items-center px-6 bg-white/5 backdrop-blur-sm">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold">{selectedUser.username?.[0] || selectedUser.email?.[0] || '?'}</div>
                      <div><h2 className="text-white font-semibold">{selectedUser.username || selectedUser.email?.split('@')[0]}</h2><p className={`text-xs ${selectedUser.online ? 'text-green-400' : 'text-gray-400'}`}>{selectedUser.online ? '● Online' : '○ Offline'}</p></div>
                    </div>
                  </div>

                  {replyTo && (
                    <div className="px-4 pt-2">
                      <div className="bg-white/10 rounded-lg p-2 flex justify-between items-center border-l-4 border-purple-500">
                        <div><span className="text-purple-400 text-xs">Replying to {replyTo.senderName}</span><p className="text-white text-sm truncate">"{replyTo.text}"</p></div>
                        <button onClick={() => setReplyTo(null)} className="text-gray-400 hover:text-white">✕</button>
                      </div>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto p-4 space-y-3">
                    {messages.filter(msg => !isDeletedForMe(msg)).map((msg, idx) => (
                      <div key={msg.id}>
                        {msg.pinned && <div className="text-center mb-2"><span className="text-xs text-yellow-400 bg-yellow-400/20 px-2 py-1 rounded-full"><FaThumbtack className="inline mr-1 text-xs" /> Pinned</span></div>}
                        <motion.div custom={idx} variants={messageVariants} initial="hidden" animate="visible" whileHover="hover" whileTap="tap" className={`flex ${msg.senderId === auth.currentUser.uid ? 'justify-end' : 'justify-start'} group`} onContextMenu={(e) => { e.preventDefault(); setShowMessageMenu(showMessageMenu === msg.id ? null : msg.id); }}>
                          <div className="relative max-w-[70%]">
                            {msg.replyTo && <div className={`text-xs mb-1 px-2 py-1 rounded-t-lg ${msg.senderId === auth.currentUser.uid ? 'bg-purple-600/50 text-right' : 'bg-white/10'}`}><span className="text-purple-300">↩️ Reply to {msg.replyTo.senderName}</span><p className="text-gray-300 truncate">"{msg.replyTo.text}"</p></div>}
                            <div className={`rounded-2xl px-4 py-2 ${msg.senderId === auth.currentUser.uid ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white' : 'bg-white/10 backdrop-blur-sm text-white'}`}>
                              <p className="break-words">{msg.edited && <span className="text-xs opacity-50 mr-1">(edited)</span>}{msg.isForwarded && <span className="text-xs opacity-50 mr-1">📨 Forwarded</span>}{msg.text}</p>
                              {msg.reaction && <span className="text-xs ml-1">{msg.reaction}</span>}
                              <div className="flex items-center justify-end gap-1 mt-1"><span className="text-xs opacity-70">{getTime(msg.timestamp)}</span><MessageStatus message={msg} /></div>
                            </div>
                            {showMessageMenu === msg.id && (
                              <div className="absolute -top-14 left-0 bg-white/10 backdrop-blur-xl rounded-full p-1 flex gap-1 shadow-2xl border border-white/20">
                                <button onClick={() => setReply(msg)} className="w-8 h-8 hover:bg-white/20 rounded-full"><FaReply className="mx-auto text-sm" /></button>
                                <button onClick={() => { setForwardMessage(msg); setShowForwardList(true); }} className="w-8 h-8 hover:bg-white/20 rounded-full"><FaForward className="mx-auto text-sm" /></button>
                                {msg.senderId === auth.currentUser.uid && <><button onClick={() => setEditMessage({ id: msg.id, newText: msg.text })} className="w-8 h-8 hover:bg-white/20 rounded-full"><FaEdit className="mx-auto text-sm" /></button><button onClick={() => deleteForEveryone(msg.id)} className="w-8 h-8 hover:bg-white/20 rounded-full"><FaTrash className="mx-auto text-sm" /></button></>}
                                <button onClick={() => deleteForMe(msg.id)} className="w-8 h-8 hover:bg-white/20 rounded-full"><FaTrash className="mx-auto text-sm" /></button>
                                <button onClick={() => togglePinMessage(msg.id, msg.pinned)} className="w-8 h-8 hover:bg-white/20 rounded-full"><FaThumbtack className={`mx-auto text-sm ${msg.pinned ? 'text-yellow-400' : ''}`} /></button>
                                {['👍', '❤️', '😂', '😮', '😢', '😡'].map(emoji => <button key={emoji} onClick={() => addReaction(msg.id, emoji)} className="w-8 h-8 hover:bg-white/20 rounded-full text-lg">{emoji}</button>)}
                              </div>
                            )}
                          </div>
                        </motion.div>
                      </div>
                    ))}
                    <div ref={messagesEndRef} />
                  </div>

                  <form onSubmit={sendMessage} className="p-4 border-t border-white/10 bg-white/5">
                    <div className="flex gap-2 items-center">
                      <button type="button" onClick={() => setShowEmoji(!showEmoji)} className="p-2 hover:bg-white/10 rounded-full"><FaSmile className="text-white text-xl" /></button>
                      <input type="text" value={newMessage} onChange={(e) => setNewMessage(e.target.value)} placeholder={replyTo ? `Reply to ${replyTo.senderName}...` : "Type a message..."} className="flex-1 bg-white/10 rounded-full px-4 py-2 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500" autoComplete="off" />
                      <button type="submit" className="bg-gradient-to-r from-purple-500 to-pink-500 text-white p-2 rounded-full w-10 h-10 flex items-center justify-center"><FaPaperPlane /></button>
                    </div>
                    {showEmoji && <div className="absolute bottom-20 z-50"><EmojiPicker onEmojiClick={(emoji) => { setNewMessage(prev => prev + emoji.emoji); setShowEmoji(false); }} /></div>}
                  </form>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center">
                  <div className="text-center"><div className="text-8xl mb-6 animate-pulse">💬</div><h2 className="text-white text-4xl font-bold bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">Ultra Chat Pro</h2><p className="text-gray-400 text-lg mt-2">Select a user to start chatting</p></div>
                </div>
              )}
            </div>
          </>
        )}

        {/* MOBILE VIEW - WhatsApp Style */}
        {isMobile && (
          <div className="w-full h-full flex flex-col">
            {/* Header */}
            <div className="bg-gradient-to-r from-purple-600 to-pink-600 px-4 py-3 flex items-center justify-between shadow-lg">
              {selectedUser ? (
                <div className="flex items-center gap-3">
                  {/* BACK BUTTON - Sirf selectedUser null karega, logout nahi */}
                  <button onClick={() => setSelectedUser(null)} className="text-white">
                    <FaArrowLeft size={20} />
                  </button>
                  <div className="flex items-center gap-3">
                    <div className="relative">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-400 to-pink-400 flex items-center justify-center text-white font-bold">{selectedUser.username?.[0] || selectedUser.email?.[0] || '?'}</div>
                      {selectedUser.online && <div className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-purple-600" />}
                    </div>
                    <div><h2 className="text-white font-semibold">{selectedUser.username || selectedUser.email?.split('@')[0]}</h2><p className="text-green-300 text-xs">{selectedUser.online ? 'Online' : 'Offline'}</p></div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-400 to-pink-400 flex items-center justify-center">
                      <span className="text-white font-bold">{auth.currentUser.email?.[0]?.toUpperCase()}</span>
                    </div>
                    <div>
                      <h1 className="text-white font-bold text-xl">Ultra Chat</h1>
                      <p className="text-green-300 text-xs">Online</p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => setDarkMode(!darkMode)} className="text-white">
                      {darkMode ? <FaSun size={18} /> : <FaMoon size={18} />}
                    </button>
                    {/* LOGOUT BUTTON - Yahi se logout hoga */}
                    <button onClick={handleLogout} className="text-white">
                      <FaSignOutAlt size={18} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {selectedUser ? (
              /* Mobile Chat View */
              <div className="flex-1 flex flex-col bg-gradient-to-br from-gray-900 to-gray-800">
                {replyTo && (
                  <div className="px-3 pt-2 bg-white/5">
                    <div className="bg-purple-500/20 rounded-lg p-2 flex justify-between items-center border-l-4 border-purple-500">
                      <div className="flex-1"><span className="text-purple-300 text-xs">Replying to {replyTo.senderName}</span><p className="text-white text-sm truncate">"{replyTo.text}"</p></div>
                      <button onClick={() => setReplyTo(null)} className="text-gray-400 px-2">✕</button>
                    </div>
                  </div>
                )}
                <div className="flex-1 overflow-y-auto p-3 space-y-2">
                  {messages.filter(msg => !isDeletedForMe(msg)).map((msg) => (
                    <div key={msg.id} className={`flex ${msg.senderId === auth.currentUser.uid ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[75%] rounded-2xl px-3 py-2 ${msg.senderId === auth.currentUser.uid ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white rounded-br-none' : 'bg-white/10 backdrop-blur-sm text-white rounded-bl-none'}`} onContextMenu={(e) => { e.preventDefault(); setShowMessageMenu(showMessageMenu === msg.id ? null : msg.id); }}>
                        {msg.replyTo && <div className={`text-xs mb-1 ${msg.senderId === auth.currentUser.uid ? 'text-purple-200' : 'text-gray-400'}`}>↪️ {msg.replyTo.senderName}</div>}
                        <p className="break-words text-sm">{msg.edited && <span className="text-xs opacity-50 mr-1">edited</span>}{msg.isForwarded && <span className="text-xs opacity-50 mr-1">📨</span>}{msg.text}</p>
                        <div className="flex items-center justify-end gap-1 mt-1"><span className="text-xs opacity-60">{getTime(msg.timestamp)}</span><MessageStatus message={msg} /></div>
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>
                <form onSubmit={sendMessage} className="p-3 bg-white/5 border-t border-white/10">
                  <div className="flex gap-2 items-center">
                    <button type="button" onClick={() => setShowEmoji(!showEmoji)} className="p-2 text-gray-400"><FaSmile size={22} /></button>
                    <input type="text" value={newMessage} onChange={(e) => setNewMessage(e.target.value)} placeholder="Type a message..." className="flex-1 bg-white/10 rounded-full px-4 py-2 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm" autoComplete="off" />
                    <button type="submit" className="bg-gradient-to-r from-purple-500 to-pink-500 text-white p-2 rounded-full w-10 h-10 flex items-center justify-center"><FaPaperPlane size={16} /></button>
                  </div>
                  {showEmoji && <div className="absolute bottom-20 left-0 right-0 z-50"><EmojiPicker onEmojiClick={(emoji) => { setNewMessage(prev => prev + emoji.emoji); setShowEmoji(false); }} /></div>}
                </form>
              </div>
            ) : (
              /* Mobile Users List - WhatsApp Style */
              <div className="flex-1 overflow-y-auto">
                <div className="p-3 bg-white/5">
                  <div className="bg-white/10 rounded-full px-4 py-2 flex items-center gap-2">
                    <FaSearch className="text-gray-400 text-sm" />
                    <input type="text" placeholder="Search or start new chat" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="flex-1 bg-transparent text-white placeholder-gray-400 focus:outline-none text-sm" />
                  </div>
                </div>
                
                {/* Online Users */}
                {onlineUsers.length > 0 && (
                  <div className="px-3 py-2">
                    <h3 className="text-green-400 text-xs font-semibold mb-2">ONLINE NOW</h3>
                    {onlineUsers.map((user) => (
                      <div key={user.id} onClick={() => setSelectedUser(user)} className="flex items-center gap-3 p-3 rounded-xl hover:bg-white/10 active:bg-white/20 transition-all cursor-pointer">
                        <div className="relative">
                          <div className="w-12 h-12 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold">{user.username?.[0] || user.email?.[0] || '?'}</div>
                          <div className="absolute bottom-0 right-0 w-3.5 h-3.5 bg-green-500 rounded-full border-2 border-gray-900" />
                        </div>
                        <div className="flex-1">
                          <div className="flex justify-between items-center">
                            <h3 className="text-white font-medium">{user.username || user.email?.split('@')[0]}</h3>
                            <span className="text-green-400 text-xs">Online</span>
                          </div>
                          <p className="text-gray-400 text-sm truncate">{getLastMessage(user.id)}</p>
                        </div>
                        {getUnreadCount(user.id) > 0 && (
                          <div className="bg-green-500 rounded-full w-5 h-5 flex items-center justify-center">
                            <span className="text-white text-xs font-bold">{getUnreadCount(user.id)}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* All Chats */}
                {offlineUsers.length > 0 && (
                  <div className="px-3 py-2">
                    <h3 className="text-gray-400 text-xs font-semibold mb-2">ALL CHATS</h3>
                    {offlineUsers.map((user) => (
                      <div key={user.id} onClick={() => setSelectedUser(user)} className="flex items-center gap-3 p-3 rounded-xl hover:bg-white/10 active:bg-white/20 transition-all cursor-pointer">
                        <div className="relative">
                          <div className="w-12 h-12 rounded-full bg-gradient-to-r from-gray-500 to-gray-600 flex items-center justify-center text-white font-bold">{user.username?.[0] || user.email?.[0] || '?'}</div>
                        </div>
                        <div className="flex-1">
                          <div className="flex justify-between items-center">
                            <h3 className="text-white font-medium">{user.username || user.email?.split('@')[0]}</h3>
                            {getUnreadCount(user.id) > 0 && (
                              <div className="bg-green-500 rounded-full w-5 h-5 flex items-center justify-center">
                                <span className="text-white text-xs font-bold">{getUnreadCount(user.id)}</span>
                              </div>
                            )}
                          </div>
                          <p className="text-gray-400 text-sm truncate">{getLastMessage(user.id)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Message Actions Menu Mobile */}
        {showMessageMenu && (
          <div className="fixed inset-0 z-50" onClick={() => setShowMessageMenu(null)}>
            <div className="absolute bottom-20 left-4 right-4 bg-white/10 backdrop-blur-xl rounded-2xl p-2 border border-white/20">
              <div className="grid grid-cols-4 gap-2">
                <button onClick={() => setReply(messages.find(m => m.id === showMessageMenu))} className="flex flex-col items-center p-3 rounded-xl hover:bg-white/10">
                  <FaReply className="text-white text-xl" />
                  <span className="text-white text-xs mt-1">Reply</span>
                </button>
                <button onClick={() => { setForwardMessage(messages.find(m => m.id === showMessageMenu)); setShowForwardList(true); }} className="flex flex-col items-center p-3 rounded-xl hover:bg-white/10">
                  <FaForward className="text-white text-xl" />
                  <span className="text-white text-xs mt-1">Forward</span>
                </button>
                {messages.find(m => m.id === showMessageMenu)?.senderId === auth.currentUser.uid && (
                  <button onClick={() => setEditMessage({ id: showMessageMenu, newText: messages.find(m => m.id === showMessageMenu)?.text })} className="flex flex-col items-center p-3 rounded-xl hover:bg-white/10">
                    <FaEdit className="text-white text-xl" />
                    <span className="text-white text-xs mt-1">Edit</span>
                  </button>
                )}
                <button onClick={() => deleteForMe(showMessageMenu)} className="flex flex-col items-center p-3 rounded-xl hover:bg-white/10">
                  <FaTrash className="text-white text-xl" />
                  <span className="text-white text-xs mt-1">Delete</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}