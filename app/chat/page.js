'use client';
import { useState, useEffect, useRef } from 'react';
import { auth, db } from '../lib/firebase';
import { signOut } from 'firebase/auth';
import { collection, query, where, onSnapshot, addDoc, doc, updateDoc, getDoc } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { FaSun, FaMoon, FaMicrophone, FaSmile, FaPaperPlane, FaSignOutAlt, FaCheckDouble, FaStop, FaReply, FaTrash, FaEdit, FaForward, FaThumbtack } from 'react-icons/fa';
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
  const messagesEndRef = useRef(null);
  const router = useRouter();

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    if (!auth.currentUser) {
      router.push('/');
      return;
    }
  }, [router]);

  // Get all users
  useEffect(() => {
    if (!auth.currentUser) return;
    const usersQuery = query(collection(db, 'users'), where('email', '!=', auth.currentUser.email));
    const unsubscribe = onSnapshot(usersQuery, (snapshot) => {
      const usersList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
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

  // SEND MESSAGE with FLYING ANIMATION
  const sendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() || !selectedUser) return;

    // Create flying paper plane
    const planeElement = document.getElementById('flying-plane');
    if (planeElement) {
      planeElement.style.animation = 'flyToTarget 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55) forwards';
    }

    // Add particles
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

  if (!auth.currentUser) return null;

  const getTime = (timestamp) => {
    if (!timestamp) return 'Just now';
    const date = timestamp.toDate?.() || new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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

  // ULTRA PRO ANIMATION VARIANTS
  const messageVariants = {
    hidden: { 
      opacity: 0, 
      scale: 0,
      rotateY: -180,
      y: 100,
      x: Math.random() * 100 - 50
    },
    visible: (custom) => ({
      opacity: 1,
      scale: 1,
      rotateY: 0,
      y: 0,
      x: 0,
      transition: {
        type: "spring",
        stiffness: 400,
        damping: 15,
        delay: custom * 0.03,
        mass: 0.8
      }
    }),
    exit: {
      opacity: 0,
      scale: 0,
      rotateY: 180,
      transition: { duration: 0.3 }
    },
    hover: {
      scale: 1.03,
      transition: { type: "spring", stiffness: 500 }
    },
    tap: {
      scale: 0.97
    }
  };

  const sidebarItemVariants = {
    hidden: { opacity: 0, x: -100, rotateY: -90 },
    visible: (custom) => ({
      opacity: 1,
      x: 0,
      rotateY: 0,
      transition: { delay: custom * 0.03, type: "spring", stiffness: 200 }
    }),
    hover: { 
      scale: 1.05, 
      x: 10,
      transition: { type: "spring", stiffness: 400 }
    }
  };

  const flyingStyles = `
    @keyframes flyToTarget {
      0% {
        transform: translate(0, 0) rotate(0deg) scale(1);
        opacity: 1;
      }
      30% {
        transform: translate(-150px, -80px) rotate(15deg) scale(1.2);
      }
      70% {
        transform: translate(-300px, -150px) rotate(30deg) scale(0.8);
      }
      100% {
        transform: translate(-450px, -250px) rotate(45deg) scale(0);
        opacity: 0;
      }
    }
    
    @keyframes float {
      0%, 100% { transform: translateY(0px); }
      50% { transform: translateY(-10px); }
    }
    
    @keyframes glow {
      0%, 100% { box-shadow: 0 0 5px rgba(168, 85, 247, 0.5); }
      50% { box-shadow: 0 0 20px rgba(168, 85, 247, 0.8); }
    }
    
    @keyframes shimmer {
      0% { background-position: -200% 0; }
      100% { background-position: 200% 0; }
    }
    
    @keyframes bounceIn {
      0% { transform: scale(0) rotate(-180deg); opacity: 0; }
      60% { transform: scale(1.2) rotate(10deg); }
      100% { transform: scale(1) rotate(0); opacity: 1; }
    }
  `;

  return (
    <div className={`${darkMode ? 'dark' : ''}`}>
      <style>{flyingStyles}</style>
      
      <div className="h-screen flex bg-gradient-to-br from-gray-900 via-purple-900 to-black relative overflow-hidden">
        
        {/* Flying Paper Plane Animation */}
        <div
          id="flying-plane"
          className="fixed z-50 pointer-events-none"
          style={{ display: 'none' }}
        >
          <div className="bg-gradient-to-r from-purple-500 to-pink-500 rounded-full p-3 shadow-2xl">
            <FaPaperPlane className="text-white text-2xl" />
          </div>
        </div>

        {/* Particle Effect on Send */}
        <AnimatePresence>
          {particles.map((particle) => (
            <motion.div
              key={particle.id}
              initial={{
                x: particle.x,
                y: particle.y,
                scale: 0,
                rotate: 0
              }}
              animate={{
                y: -200,
                x: particle.x + (Math.random() - 0.5) * 200,
                scale: 1,
                rotate: particle.rotation * 2,
                opacity: 0
              }}
              transition={{ duration: 1, ease: "easeOut" }}
              className="fixed z-50 pointer-events-none rounded-full"
              style={{
                width: particle.size,
                height: particle.size,
                background: particle.color,
                boxShadow: `0 0 10px ${particle.color}`
              }}
            />
          ))}
        </AnimatePresence>

        {/* Forward List Modal */}
        <AnimatePresence>
          {showForwardList && (
            <motion.div 
              initial={{ opacity: 0, backdropFilter: "blur(0px)" }}
              animate={{ opacity: 1, backdropFilter: "blur(8px)" }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center"
            >
              <motion.div 
                initial={{ scale: 0.5, rotateY: -90 }}
                animate={{ scale: 1, rotateY: 0 }}
                exit={{ scale: 0.5, rotateY: 90 }}
                className="bg-white/10 backdrop-blur-xl rounded-2xl p-4 w-80 max-h-96 overflow-y-auto border border-white/20"
              >
                <h3 className="text-white font-semibold mb-3 text-center">Forward to...</h3>
                {users.filter(u => u.id !== selectedUser?.id).map((user, idx) => (
                  <motion.div
                    key={user.id}
                    initial={{ opacity: 0, x: -50 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.05 }}
                    onClick={() => forwardMessageTo(user.id)}
                    className="flex items-center gap-3 p-3 hover:bg-white/20 rounded-lg cursor-pointer transition-all"
                  >
                    <motion.div 
                      whileHover={{ scale: 1.2, rotate: 10 }}
                      className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center text-white"
                    >
                      {user.username?.[0] || user.email?.[0] || '?'}
                    </motion.div>
                    <span className="text-white">{user.username || user.email?.split('@')[0]}</span>
                  </motion.div>
                ))}
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setShowForwardList(false)}
                  className="w-full mt-2 p-2 bg-red-500/20 text-red-400 rounded-lg"
                >
                  Cancel
                </motion.button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Edit Message Modal */}
        <AnimatePresence>
          {editMessage && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center"
            >
              <motion.div 
                initial={{ scale: 0.3, rotateX: -90 }}
                animate={{ scale: 1, rotateX: 0 }}
                exit={{ scale: 0.3, rotateX: 90 }}
                className="bg-white/10 backdrop-blur-xl rounded-2xl p-4 w-96 border border-white/20"
              >
                <h3 className="text-white font-semibold mb-3">Edit Message</h3>
                <input
                  type="text"
                  value={editMessage.newText}
                  onChange={(e) => setEditMessage({ ...editMessage, newText: e.target.value })}
                  className="w-full bg-white/10 rounded-lg px-4 py-2 text-white mb-3 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  autoFocus
                />
                <div className="flex gap-2">
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={handleEditMessage}
                    className="flex-1 bg-gradient-to-r from-purple-500 to-pink-500 text-white py-2 rounded-lg"
                  >
                    Save
                  </motion.button>
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setEditMessage(null)}
                    className="flex-1 bg-white/10 text-white py-2 rounded-lg"
                  >
                    Cancel
                  </motion.button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Sidebar */}
        <motion.div 
          initial={{ x: -300, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 20 }}
          className="w-80 bg-white/5 backdrop-blur-xl border-r border-white/10 flex flex-col z-10"
        >
          <div className="p-4 border-b border-white/10">
            <div className="flex items-center justify-between mb-4">
              <motion.div 
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 300 }}
                className="flex items-center gap-2"
              >
                <motion.div 
                  whileHover={{ scale: 1.1, rotate: 10 }}
                  className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center"
                >
                  <span className="text-white font-bold">
                    {auth.currentUser.email?.[0]?.toUpperCase()}
                  </span>
                </motion.div>
                <div>
                  <h2 className="text-white font-semibold text-sm">
                    {auth.currentUser.email?.split('@')[0]}
                  </h2>
                  <p className="text-green-400 text-xs flex items-center gap-1">
                    <motion.span 
                      animate={{ scale: [1, 1.2, 1] }}
                      transition={{ duration: 1, repeat: Infinity }}
                      className="w-2 h-2 bg-green-400 rounded-full"
                    />
                    Online
                  </p>
                </div>
              </motion.div>
              <div className="flex gap-2">
                <motion.button
                  whileHover={{ scale: 1.1, rotate: 180 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setDarkMode(!darkMode)}
                  className="p-2 bg-white/10 rounded-lg hover:bg-white/20"
                >
                  {darkMode ? <FaSun className="text-yellow-400" /> : <FaMoon className="text-white" />}
                </motion.button>
                <motion.button
                  whileHover={{ scale: 1.1 }}
                  whileTap={{ scale: 0.9 }}
                  onClick={handleLogout}
                  className="p-2 bg-red-500/20 rounded-lg hover:bg-red-500/30"
                >
                  <FaSignOutAlt className="text-red-400" />
                </motion.button>
              </div>
            </div>
            <motion.input
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.5 }}
              type="text"
              placeholder="🔍 Search users..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-white/10 rounded-lg px-4 py-2 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
            />
          </div>
          <div className="flex-1 overflow-y-auto">
            {filteredUsers.map((user, idx) => (
              <motion.div
                key={user.id}
                custom={idx}
                variants={sidebarItemVariants}
                initial="hidden"
                animate="visible"
                whileHover="hover"
                onClick={() => setSelectedUser(user)}
                className={`flex items-center gap-3 p-3 cursor-pointer transition-all ${
                  selectedUser?.id === user.id ? 'bg-white/20' : 'hover:bg-white/10'
                }`}
              >
                <div className="relative">
                  <motion.div 
                    whileHover={{ scale: 1.2 }}
                    className="w-12 h-12 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold text-lg"
                  >
                    {user.username?.[0] || user.email?.[0] || '?'}
                  </motion.div>
                  {user.online && (
                    <motion.div 
                      initial={{ scale: 0 }}
                      animate={{ scale: 1 }}
                      className="absolute bottom-0 right-0 w-3 h-3 bg-green-500 rounded-full border-2 border-black"
                    />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-white font-medium truncate">{user.username || user.email?.split('@')[0]}</h3>
                  <p className="text-gray-400 text-xs">{user.online ? '🟢 Online' : '⚫ Offline'}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Chat Area */}
        <div className="flex-1 flex flex-col z-10">
          {selectedUser ? (
            <>
              <motion.div 
                initial={{ y: -100, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 200 }}
                className="h-16 border-b border-white/10 flex items-center px-6 bg-white/5 backdrop-blur-sm"
              >
                <div className="flex items-center gap-3">
                  <motion.div 
                    whileHover={{ scale: 1.1, rotate: 5 }}
                    className="w-10 h-10 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 flex items-center justify-center text-white font-bold"
                  >
                    {selectedUser.username?.[0] || selectedUser.email?.[0] || '?'}
                  </motion.div>
                  <div>
                    <h2 className="text-white font-semibold">{selectedUser.username || selectedUser.email?.split('@')[0]}</h2>
                    <motion.p 
                      animate={{ opacity: [0.5, 1, 0.5] }}
                      transition={{ duration: 2, repeat: Infinity }}
                      className={`text-xs ${selectedUser.online ? 'text-green-400' : 'text-gray-400'}`}
                    >
                      {selectedUser.online ? '● Online' : '○ Offline'}
                    </motion.p>
                  </div>
                </div>
              </motion.div>

              {/* Reply Preview */}
              <AnimatePresence>
                {replyTo && (
                  <motion.div 
                    initial={{ y: -50, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: -50, opacity: 0 }}
                    className="px-4 pt-2"
                  >
                    <div className="bg-white/10 rounded-lg p-2 flex justify-between items-center border-l-4 border-purple-500">
                      <div>
                        <span className="text-purple-400 text-xs">Replying to {replyTo.senderName}</span>
                        <p className="text-white text-sm truncate max-w-md">"{replyTo.text}"</p>
                      </div>
                      <motion.button 
                        whileHover={{ scale: 1.1, rotate: 90 }}
                        onClick={() => setReplyTo(null)} 
                        className="text-gray-400 hover:text-white"
                      >
                        ✕
                      </motion.button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                <AnimatePresence>
                  {messages.filter(msg => !isDeletedForMe(msg)).map((msg, idx) => (
                    <div key={msg.id}>
                      {msg.pinned && (
                        <motion.div 
                          initial={{ scale: 0, y: -20 }}
                          animate={{ scale: 1, y: 0 }}
                          className="text-center mb-2"
                        >
                          <motion.span 
                            animate={{ boxShadow: ["0 0 5px gold", "0 0 20px gold", "0 0 5px gold"] }}
                            transition={{ duration: 2, repeat: Infinity }}
                            className="text-xs text-yellow-400 bg-yellow-400/20 px-2 py-1 rounded-full inline-flex items-center gap-1"
                          >
                            <FaThumbtack className="text-xs" /> Pinned Message
                          </motion.span>
                        </motion.div>
                      )}
                      
                      <motion.div
                        custom={idx}
                        variants={messageVariants}
                        initial="hidden"
                        animate="visible"
                        exit="exit"
                        whileHover="hover"
                        whileTap="tap"
                        className={`flex ${msg.senderId === auth.currentUser.uid ? 'justify-end' : 'justify-start'} group`}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setShowMessageMenu(showMessageMenu === msg.id ? null : msg.id);
                        }}
                      >
                        <div className="relative max-w-[70%]">
                          {msg.replyTo && (
                            <motion.div 
                              initial={{ opacity: 0, x: msg.senderId === auth.currentUser.uid ? 50 : -50 }}
                              animate={{ opacity: 1, x: 0 }}
                              className={`text-xs mb-1 px-2 py-1 rounded-t-lg ${msg.senderId === auth.currentUser.uid ? 'bg-purple-600/50 text-right' : 'bg-white/10'}`}
                            >
                              <span className="text-purple-300">↩️ Reply to {msg.replyTo.senderName}</span>
                              <p className="text-gray-300 truncate max-w-xs">"{msg.replyTo.text}"</p>
                            </motion.div>
                          )}
                          
                          <motion.div 
                            whileHover={{ scale: 1.02 }}
                            className={`rounded-2xl px-4 py-2 ${
                              msg.senderId === auth.currentUser.uid
                                ? 'bg-gradient-to-r from-purple-500 to-pink-500 text-white'
                                : 'bg-white/10 backdrop-blur-sm text-white'
                            } ${msg.pinned ? 'animate-glow' : ''}`}
                            style={{
                              animation: msg.pinned ? 'glow 2s infinite' : 'none'
                            }}
                          >
                            <p className="break-words">
                              {msg.edited && <span className="text-xs opacity-50 mr-1">(edited)</span>}
                              {msg.isForwarded && <span className="text-xs opacity-50 mr-1">📨 Forwarded</span>}
                              {msg.text}
                            </p>
                            {msg.reaction && (
                              <motion.span 
                                initial={{ scale: 0, rotate: -180 }}
                                animate={{ scale: 1, rotate: 0 }}
                                className="text-xs ml-1 inline-block"
                              >
                                {msg.reaction}
                              </motion.span>
                            )}
                            <div className="flex items-center justify-end gap-1 mt-1">
                              <span className="text-xs opacity-70">{getTime(msg.timestamp)}</span>
                              <MessageStatus message={msg} />
                            </div>
                          </motion.div>
                          
                          {/* Message Actions Menu */}
                          <AnimatePresence>
                            {showMessageMenu === msg.id && (
                              <motion.div 
                                initial={{ scale: 0, y: 10, opacity: 0 }}
                                animate={{ scale: 1, y: 0, opacity: 1 }}
                                exit={{ scale: 0, y: 10, opacity: 0 }}
                                className="absolute -top-14 left-0 bg-white/10 backdrop-blur-xl rounded-full p-1 flex gap-1 shadow-2xl z-50 border border-white/20"
                              >
                                <motion.button whileHover={{ scale: 1.2, rotate: 10 }} whileTap={{ scale: 0.9 }} onClick={() => setReply(msg)} className="w-8 h-8 hover:bg-white/20 rounded-full" title="Reply">
                                  <FaReply className="mx-auto text-sm" />
                                </motion.button>
                                <motion.button whileHover={{ scale: 1.2 }} whileTap={{ scale: 0.9 }} onClick={() => { setForwardMessage(msg); setShowForwardList(true); }} className="w-8 h-8 hover:bg-white/20 rounded-full" title="Forward">
                                  <FaForward className="mx-auto text-sm" />
                                </motion.button>
                                {msg.senderId === auth.currentUser.uid && (
                                  <>
                                    <motion.button whileHover={{ scale: 1.2 }} whileTap={{ scale: 0.9 }} onClick={() => setEditMessage({ id: msg.id, newText: msg.text })} className="w-8 h-8 hover:bg-white/20 rounded-full" title="Edit">
                                      <FaEdit className="mx-auto text-sm" />
                                    </motion.button>
                                    <motion.button whileHover={{ scale: 1.2 }} whileTap={{ scale: 0.9 }} onClick={() => deleteForEveryone(msg.id)} className="w-8 h-8 hover:bg-white/20 rounded-full" title="Delete for everyone">
                                      <FaTrash className="mx-auto text-sm" />
                                    </motion.button>
                                  </>
                                )}
                                <motion.button whileHover={{ scale: 1.2 }} whileTap={{ scale: 0.9 }} onClick={() => deleteForMe(msg.id)} className="w-8 h-8 hover:bg-white/20 rounded-full" title="Delete for me">
                                  <FaTrash className="mx-auto text-sm" />
                                </motion.button>
                                <motion.button whileHover={{ scale: 1.2 }} whileTap={{ scale: 0.9 }} onClick={() => togglePinMessage(msg.id, msg.pinned)} className="w-8 h-8 hover:bg-white/20 rounded-full" title={msg.pinned ? "Unpin" : "Pin"}>
                                  <FaThumbtack className={`mx-auto text-sm ${msg.pinned ? 'text-yellow-400' : ''}`} />
                                </motion.button>
                                {['👍', '❤️', '😂', '😮', '😢', '😡'].map(emoji => (
                                  <motion.button
                                    key={emoji}
                                    whileHover={{ scale: 1.3, rotate: 15 }}
                                    whileTap={{ scale: 0.8 }}
                                    onClick={() => addReaction(msg.id, emoji)}
                                    className="w-8 h-8 hover:bg-white/20 rounded-full text-lg"
                                  >
                                    {emoji}
                                  </motion.button>
                                ))}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </motion.div>
                    </div>
                  ))}
                </AnimatePresence>
                <div ref={messagesEndRef} />
              </div>

              <motion.form 
                initial={{ y: 100, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 200 }}
                onSubmit={sendMessage} 
                className="p-4 border-t border-white/10 bg-white/5"
              >
                <div className="flex gap-2 items-center">
                  <motion.button
                    whileHover={{ scale: 1.1, rotate: 10 }}
                    whileTap={{ scale: 0.9 }}
                    type="button"
                    onClick={() => setShowEmoji(!showEmoji)}
                    className="p-2 hover:bg-white/10 rounded-full"
                  >
                    <FaSmile className="text-white text-xl" />
                  </motion.button>
                  <motion.input
                    whileFocus={{ scale: 1.02, boxShadow: "0 0 20px rgba(168, 85, 247, 0.5)" }}
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder={replyTo ? `Reply to ${replyTo.senderName}...` : "Type a message..."}
                    className="flex-1 bg-white/10 rounded-full px-4 py-2 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 transition-all"
                    autoComplete="off"
                  />
                  <motion.button
                    whileHover={{ scale: 1.15, rotate: 15 }}
                    whileTap={{ scale: 0.9 }}
                    animate={{ 
                      y: [0, -3, 0],
                      transition: { duration: 1, repeat: Infinity }
                    }}
                    type="submit"
                    className="bg-gradient-to-r from-purple-500 to-pink-500 text-white p-2 rounded-full w-10 h-10 flex items-center justify-center shadow-lg"
                  >
                    <FaPaperPlane />
                  </motion.button>
                </div>
                <AnimatePresence>
                  {showEmoji && (
                    <motion.div 
                      initial={{ scale: 0, y: 20, opacity: 0 }}
                      animate={{ scale: 1, y: 0, opacity: 1 }}
                      exit={{ scale: 0, y: 20, opacity: 0 }}
                      className="absolute bottom-20 z-50"
                    >
                      <EmojiPicker onEmojiClick={(emoji) => { setNewMessage(prev => prev + emoji.emoji); setShowEmoji(false); }} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.form>
            </>
          ) : (
            <motion.div 
              initial={{ opacity: 0, scale: 0.8, rotateY: -90 }}
              animate={{ opacity: 1, scale: 1, rotateY: 0 }}
              transition={{ type: "spring", stiffness: 200, delay: 0.2 }}
              className="flex-1 flex items-center justify-center"
            >
              <div className="text-center">
                <motion.div
                  animate={{ 
                    rotate: 360,
                    scale: [1, 1.2, 1],
                  }}
                  transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                  className="text-8xl mb-6"
                >
                  💬
                </motion.div>
                <motion.h2 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 }}
                  className="text-white text-4xl font-bold bg-gradient-to-r from-purple-400 via-pink-400 to-purple-400 bg-clip-text text-transparent"
                  style={{
                    backgroundSize: '200% auto',
                    animation: 'shimmer 3s linear infinite'
                  }}
                >
                  Ultra Chat Pro
                </motion.h2>
                <motion.p 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 0.5 }}
                  className="text-gray-400 text-lg mt-2"
                >
                  Select a user to start chatting
                </motion.p>
                <div className="mt-8 flex gap-3 justify-center">
                  {[...Array(3)].map((_, i) => (
                    <motion.div
                      key={i}
                      animate={{ 
                        y: [0, -20, 0],
                        scale: [1, 1.2, 1],
                        backgroundColor: i === 0 ? '#a855f7' : i === 1 ? '#ec4899' : '#a855f7'
                      }}
                      transition={{ 
                        duration: 1, 
                        repeat: Infinity, 
                        delay: i * 0.2 
                      }}
                      className="w-3 h-3 rounded-full"
                    />
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}