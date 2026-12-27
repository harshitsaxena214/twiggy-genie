"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Cart, type Profile } from "./api";
import { CartPanel } from "./CartPanel";
import { MessageView, messageText } from "./MessageView";
import { SettingsDialog } from "./SettingsDialog";
import { useSpeech } from "./useSpeech";

const CART_REFRESH_MS = 5_000;

// Only the new text is sent. The server already has the conversation.
const transport = new DefaultChatTransport<UIMessage>({
  api: "/api/chat",
  prepareSendMessagesRequest: ({ messages }) => ({ body: { text: messages.slice(-1).map(messageText).join("") } }),
});

interface Props {
  initialMessages: UIMessage[];
  initialProfile: Profile;
  suggestions: string[];
}

export function ChatApp({ initialMessages, initialProfile, suggestions }: Props) {
  const router = useRouter();
  const [profile, setProfile] = useState(initialProfile);
  const [cart, setCart] = useState<Cart | null>(null);
  const [input, setInput] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const refreshCart = useCallback(async () => {
    // A failed refresh keeps the last known cart. The next one runs in a few seconds.
    await api<Cart>("/api/cart").then(setCart, () => undefined);
  }, []);

  const { messages, sendMessage, setMessages, status, error } = useChat({
    messages: initialMessages,
    transport,
    onFinish: ({ message }) => {
      void refreshCart();
      if (readAloud) speech.speak(messageText(message));
    },
  });
  const ready = status === "ready" || status === "error";

  const send = (text: string) => {
    if (!text.trim() || !ready) return;
    setInput("");
    void sendMessage({ text: text.trim() });
  };
  const speech = useSpeech(send);

  // Items added from another MCP client also show up here.
  useEffect(() => {
    void refreshCart();
    const timer = setInterval(() => {
      if (!document.hidden) void refreshCart();
    }, CART_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refreshCart]);

  // Braces matter: newer browsers return a Promise here, and React would treat it as a cleanup function.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll whenever the conversation changes
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  async function newChat() {
    await api("/api/chat", "DELETE");
    setMessages([]);
  }

  async function logOut() {
    await api("/api/auth/logout", "POST");
    router.refresh();
  }

  return (
    <div className="app">
      <header>
        <h1>Twiggy Genie</h1>
        <nav>
          {speech.canSpeak && (
            <button type="button" aria-pressed={readAloud} onClick={() => setReadAloud(!readAloud)}>
              {readAloud ? "Voice on" : "Voice off"}
            </button>
          )}
          <button type="button" onClick={newChat} disabled={!ready}>
            New chat
          </button>
          <button type="button" onClick={() => setShowSettings(true)}>
            Profile
          </button>
          <button type="button" onClick={logOut}>
            Log out
          </button>
        </nav>
      </header>
      <main className="chat">
        <div className="messages">
          {!messages.length && (
            <div className="welcome">
              <h2>What would you like to eat?</h2>
              <p className="muted">
                Delivering to {profile.address}. Diet: {profile.diet}.{" "}
                {profile.allergens.length
                  ? `Avoiding ${profile.allergens.join(", ").replaceAll("_", " ")}.`
                  : "No allergies saved."}
              </p>
              <div className="chips">
                {suggestions.map((s) => (
                  <button type="button" key={s} onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((message, i) => (
            <MessageView
              key={message.id}
              message={message}
              onConfirm={ready && i === messages.length - 1 ? () => send("Yes, place the order") : undefined}
            />
          ))}
          {status === "submitted" && (
            <p className="muted" role="status">
              Genie is thinking
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              I could not reach Genie. Please try again.
            </p>
          )}
          <div ref={bottom} className="bottom" />
        </div>
        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault();
            send(input);
          }}
        >
          <input
            aria-label="Message Genie"
            placeholder="Something spicy under ₹300, no peanuts"
            value={input}
            maxLength={1000}
            onChange={(event) => setInput(event.target.value)}
          />
          {speech.canListen && (
            <button type="button" aria-pressed={speech.listening} onClick={speech.toggleListening}>
              {speech.listening ? "Listening" : "Speak"}
            </button>
          )}
          <button type="submit" className="primary" disabled={!ready || !input.trim()}>
            Send
          </button>
        </form>
      </main>
      <CartPanel cart={cart} onChange={refreshCart} />
      {showSettings && (
        <SettingsDialog
          profile={profile}
          onClose={() => setShowSettings(false)}
          onSaved={(saved) => {
            setProfile(saved);
            setShowSettings(false);
            void refreshCart();
          }}
        />
      )}
    </div>
  );
}
