import React, { createContext, useState } from 'react';
import { chatAPI } from '../services/api';
import toast from 'react-hot-toast';

export const ChatContext = createContext(null);

export const ChatProvider = ({ children }) => {
  const [chats, setChats] = useState([]);
  const [activeChat, setActiveChat] = useState(null);
  const [loadingChats, setLoadingChats] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);

  const updateChatSummary = (chat, assistantMessage) => {
    setChats((current) => current.map((item) => (
      item._id === chat._id
        ? {
            ...item,
            title: chat.title,
            subject: chat.subject,
            lastActivity: chat.lastActivity,
            lastMessage: assistantMessage?.content || item.lastMessage,
            messageCount: chat.messages?.length || item.messageCount,
          }
        : item
    )));
  };

  const loadChats = async () => {
    setLoadingChats(true);

    try {
      const { data } = await chatAPI.getAll();
      setChats(data.chats);
    } catch {
      toast.error('Failed to load conversations');
    } finally {
      setLoadingChats(false);
    }
  };

  const loadChat = async (chatId) => {
    try {
      const { data } = await chatAPI.getById(chatId);
      setActiveChat(data.chat);
      return data.chat;
    } catch {
      toast.error('Failed to load conversation');
      return null;
    }
  };

  const createChat = async (subject = 'General') => {
    try {
      const { data } = await chatAPI.create({ subject });
      const newChat = {
        ...data.chat,
        messageCount: 0,
        lastMessage: '',
      };

      setChats((current) => [newChat, ...current]);
      setActiveChat(data.chat);
      return data.chat;
    } catch {
      toast.error('Failed to create conversation');
      return null;
    }
  };

  const deleteChat = async (chatId) => {
    try {
      await chatAPI.delete(chatId);
      setChats((current) => current.filter((chat) => chat._id !== chatId));
      setActiveChat((current) => (current?._id === chatId ? null : current));
      toast.success('Conversation deleted');
    } catch {
      toast.error('Failed to delete conversation');
    }
  };

  const replaceTempMessage = (tempId, userMessage, assistantMessage, chat) => {
    setActiveChat((current) => {
      if (!current) return current;

      return {
        ...chat,
        messages: current.messages
          .filter((message) => message._id !== tempId)
          .concat(userMessage, assistantMessage),
      };
    });

    updateChatSummary(chat, assistantMessage);
  };

  const removeTempMessage = (tempId) => {
    setActiveChat((current) => {
      if (!current) return current;

      return {
        ...current,
        messages: current.messages.filter((message) => message._id !== tempId),
      };
    });
  };

  const sendTextMessage = async (question, subject) => {
    if (!activeChat) return;

    const tempId = `temp_${Date.now()}`;
    const tempUserMsg = {
      _id: tempId,
      role: 'user',
      content: question,
      inputType: 'text',
      timestamp: new Date().toISOString(),
    };

    setSendingMessage(true);
    setActiveChat((current) => ({
      ...current,
      messages: [...current.messages, tempUserMsg],
    }));

    try {
      const { data } = await chatAPI.askText(activeChat._id, question, subject);
      replaceTempMessage(tempId, data.userMessage, data.assistantMessage, data.chat);
    } catch (error) {
      removeTempMessage(tempId);
      toast.error(error.response?.data?.message || 'Failed to send message');
    } finally {
      setSendingMessage(false);
    }
  };

  const sendImageMessage = async (imageFile, question, subject) => {
    if (!activeChat) return;

    const tempId = `temp_${Date.now()}`;
    const tempUserMsg = {
      _id: tempId,
      role: 'user',
      content: question || 'Analyzing image...',
      inputType: 'image',
      imageUrl: URL.createObjectURL(imageFile),
      timestamp: new Date().toISOString(),
    };

    setSendingMessage(true);
    setActiveChat((current) => ({
      ...current,
      messages: [...current.messages, tempUserMsg],
    }));

    try {
      const { data } = await chatAPI.askImage(activeChat._id, imageFile, question, subject);
      replaceTempMessage(tempId, data.userMessage, data.assistantMessage, data.chat);
    } catch (error) {
      removeTempMessage(tempId);
      toast.error(error.response?.data?.message || 'Failed to send image');
    } finally {
      setSendingMessage(false);
      URL.revokeObjectURL(tempUserMsg.imageUrl);
    }
  };

  const sendVoiceMessage = async (audioBlob, subject) => {
    if (!activeChat) return;

    const tempId = `temp_${Date.now()}`;
    const tempUserMsg = {
      _id: tempId,
      role: 'user',
      content: 'Transcribing voice...',
      inputType: 'voice',
      timestamp: new Date().toISOString(),
    };

    setSendingMessage(true);
    setActiveChat((current) => ({
      ...current,
      messages: [...current.messages, tempUserMsg],
    }));

    try {
      const { data } = await chatAPI.askVoice(activeChat._id, audioBlob, subject);
      replaceTempMessage(tempId, data.userMessage, data.assistantMessage, data.chat);

      if (data.transcript) {
        const preview = data.transcript.length > 50
          ? `${data.transcript.substring(0, 50)}...`
          : data.transcript;
        toast.success(`Transcribed: "${preview}"`);
      }
    } catch (error) {
      removeTempMessage(tempId);
      toast.error(error.response?.data?.message || 'Failed to send voice note');
    } finally {
      setSendingMessage(false);
    }
  };

  return (
    <ChatContext.Provider value={{
      chats,
      activeChat,
      loadingChats,
      sendingMessage,
      loadChats,
      loadChat,
      createChat,
      deleteChat,
      sendTextMessage,
      sendImageMessage,
      sendVoiceMessage,
      setActiveChat,
    }}>
      {children}
    </ChatContext.Provider>
  );
};
