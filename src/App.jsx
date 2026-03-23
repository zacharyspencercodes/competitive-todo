import React, { useEffect, useMemo, useState } from "react";
import { initializeApp } from "firebase/app";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/card";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./components/ui/tabs";
import { Badge } from "./components/ui/badge";
import { Progress } from "./components/ui/progress";
import { Checkbox } from "./components/ui/checkbox";
import { ScrollArea } from "./components/ui/scroll-area";
import { Separator } from "./components/ui/separator";
import {
  AlertTriangle,
  BarChart3,
  Clock3,
  FileText,
  Flame,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCcw,
  Swords,
  Target,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";

const STORAGE_KEY = "competitive_coop_productivity_room_setup_v1";

const difficultyMap = {
  1: { label: "Easy", points: 10 },
  2: { label: "Light", points: 20 },
  3: { label: "Medium", points: 35 },
  4: { label: "Hard", points: 55 },
  5: { label: "Brutal", points: 80 },
};

const ownerColors = {
  a: "bg-blue-500/15 text-blue-200 border-blue-400/30",
  b: "bg-rose-500/15 text-rose-200 border-rose-400/30",
};

const starterRoomSettings = {
  userA: "You",
  userB: "Rival",
  weeklyPenalty: "Loser buys coffee",
  easyTaskCap: 3,
  escalationEnabled: true,
  roomName: "Shared Execution Arena",
};

const starterTasks = [
  {
    title: "Complete 1 focused study block",
    owner: "You",
    difficulty: 3,
    notes: "Define success before starting, then write what you actually completed before claiming the points.",
    completed: false,
    completedAt: null,
    notesLocked: false,
  },
  {
    title: "Send one meaningful outreach message",
    owner: "Rival",
    difficulty: 3,
    notes: "Include who you contacted and what the outcome was before marking this done.",
    completed: false,
    completedAt: null,
    notesLocked: false,
  },
];

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "",
};

const firebaseReady = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);
const firebaseApp = firebaseReady ? initializeApp(firebaseConfig) : null;
const db = firebaseApp ? getFirestore(firebaseApp) : null;

function isToday(iso) {
  if (!iso) return false;
  const d = new Date(iso);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function startOfWeek(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function isThisWeek(iso) {
  if (!iso) return false;
  const d = new Date(iso);
  return d >= startOfWeek(new Date());
}

function formatRelative(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function pointsForTask(task) {
  return difficultyMap[task.difficulty]?.points ?? 0;
}

function completedTasks(tasks) {
  return tasks.filter((t) => t.completed);
}

function sanitizeRoomId(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

function taskFromDoc(snapshot) {
  const data = snapshot.data() || {};
  return {
    id: snapshot.id,
    title: data.title || "",
    owner: data.owner || "You",
    difficulty: Number(data.difficulty || 3),
    notes: data.notes || "",
    completed: Boolean(data.completed),
    completedAt: data.completedAt || null,
    notesLocked: data.notesLocked ?? Boolean(data.completed),
    createdAt:
      data.createdAt?.toDate?.()?.toISOString?.() ||
      data.createdAt ||
      new Date().toISOString(),
  };
}

function computeStats(settings, tasks) {
  const players = [settings.userA, settings.userB];
  const todayCompleted = completedTasks(tasks).filter((t) => isToday(t.completedAt));
  const weekCompleted = completedTasks(tasks).filter((t) => isThisWeek(t.completedAt));

  const byOwner = (items, owner) => items.filter((t) => t.owner === owner);

  const cappedTodayPoints = (owner) => {
    const own = byOwner(todayCompleted, owner);
    let easySeen = 0;
    return own.reduce((sum, task) => {
      if (task.difficulty === 1) {
        easySeen += 1;
        if (easySeen > settings.easyTaskCap) return sum;
      }
      return sum + pointsForTask(task);
    }, 0);
  };

  const weekPoints = (owner) =>
    byOwner(weekCompleted, owner).reduce((sum, t) => sum + pointsForTask(t), 0);

  const avgDifficultyWeek = (owner) => {
    const own = byOwner(weekCompleted, owner);
    if (!own.length) return 0;
    return own.reduce((sum, t) => sum + t.difficulty, 0) / own.length;
  };

  const openTasks = (owner) => tasks.filter((t) => !t.completed && t.owner === owner).length;
  const completedTodayCount = (owner) => byOwner(todayCompleted, owner).length;
  const completedWeekCount = (owner) => byOwner(weekCompleted, owner).length;
  const lowValueCountToday = (owner) =>
    byOwner(todayCompleted, owner).filter((t) => t.difficulty === 1).length;

  const result = {};
  players.forEach((owner) => {
    result[owner] = {
      todayPoints: cappedTodayPoints(owner),
      weekPoints: weekPoints(owner),
      avgDifficultyWeek: avgDifficultyWeek(owner),
      openTasks: openTasks(owner),
      completedTodayCount: completedTodayCount(owner),
      completedWeekCount: completedWeekCount(owner),
      lowValueCountToday: lowValueCountToday(owner),
    };
  });

  return result;
}

export default function CompetitiveCoopProductivityApp() {
  const [roomId, setRoomId] = useState("");
  const [identity, setIdentity] = useState("A");
  const [connected, setConnected] = useState(false);
  const [loadingRoom, setLoadingRoom] = useState(false);
  const [settings, setSettings] = useState(starterRoomSettings);
  const [tasks, setTasks] = useState([]);
  const [draft, setDraft] = useState({
    title: "",
    notes: "",
    owner: starterRoomSettings.userA,
    difficulty: 3,
  });
  const [roomForm, setRoomForm] = useState({ roomId: "", identity: "A" });
  const [copied, setCopied] = useState(false);
  const [firebaseError, setFirebaseError] = useState("");
  const [noteDrafts, setNoteDrafts] = useState({});

  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    const urlRoom = new URLSearchParams(window.location.search).get("room");
    const urlSide = new URLSearchParams(window.location.search).get("side");
    const nextRoom = sanitizeRoomId(urlRoom || saved?.roomId || "");
    const nextIdentity = urlSide === "B" ? "B" : saved?.identity === "B" ? "B" : "A";
    setRoomForm({ roomId: nextRoom, identity: nextIdentity });
  }, []);

  useEffect(() => {
    if (!connected || !roomId || !db) return;

    const roomRef = doc(db, "rooms", roomId);
    const tasksRef = query(
      collection(db, "rooms", roomId, "tasks"),
      orderBy("createdAt", "desc")
    );

    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        const data = snap.data();
        if (data) {
          setSettings({
            ...starterRoomSettings,
            ...data,
          });
        }
      },
      (err) => setFirebaseError(err.message || "Failed to sync room settings.")
    );

    const unsubTasks = onSnapshot(
      tasksRef,
      (snap) => {
        setTasks(snap.docs.map(taskFromDoc));
      },
      (err) => setFirebaseError(err.message || "Failed to sync tasks.")
    );

    return () => {
      unsubRoom();
      unsubTasks();
    };
  }, [connected, roomId]);

  useEffect(() => {
    const currentOwner = identity === "A" ? settings.userA : settings.userB;
    setDraft((d) => ({ ...d, owner: currentOwner }));
  }, [identity, settings.userA, settings.userB]);

  const players = [settings.userA, settings.userB];
  const stats = useMemo(() => computeStats(settings, tasks), [settings, tasks]);

  const leaderToday =
    players.slice().sort((a, b) => stats[b].todayPoints - stats[a].todayPoints)[0] ||
    settings.userA;

  const leaderWeek =
    players.slice().sort((a, b) => stats[b].weekPoints - stats[a].weekPoints)[0] ||
    settings.userA;

  const myOwner = identity === "A" ? settings.userA : settings.userB;

  const shareUrl =
    typeof window !== "undefined" && roomId
      ? `${window.location.origin}${window.location.pathname}?room=${roomId}&side=${
          identity === "A" ? "B" : "A"
        }`
      : "";

  const activity = useMemo(() => {
    return [...tasks]
      .filter((t) => t.completed && t.completedAt)
      .sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt))
      .slice(0, 12);
  }, [tasks]);

  function getTaskNoteValue(task) {
    return noteDrafts[task.id] ?? task.notes ?? "";
  }

  async function saveTaskNotes(task) {
    const draftValue = noteDrafts[task.id];
    if (draftValue === undefined || draftValue === task.notes) return;
    await updateTask(task, "notes", draftValue);
    setNoteDrafts((prev) => {
      const next = { ...prev };
      delete next[task.id];
      return next;
    });
  }

  async function createOrJoinRoom() {
    const sanitized = sanitizeRoomId(roomForm.roomId);
    if (!sanitized) return;

    if (!db) {
      setFirebaseError(
        "Firebase is not configured yet. Add your VITE_FIREBASE_* environment variables first."
      );
      return;
    }

    setLoadingRoom(true);
    setFirebaseError("");

    try {
      const roomRef = doc(db, "rooms", sanitized);
      const roomSnap = await getDoc(roomRef);

      if (!roomSnap.exists()) {
        await setDoc(roomRef, {
          ...starterRoomSettings,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        for (const task of starterTasks) {
          await addDoc(collection(db, "rooms", sanitized, "tasks"), {
            ...task,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ roomId: sanitized, identity: roomForm.identity })
      );

      const params = new URLSearchParams(window.location.search);
      params.set("room", sanitized);
      params.set("side", roomForm.identity);
      window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);

      setRoomId(sanitized);
      setIdentity(roomForm.identity);
      setConnected(true);
    } catch (err) {
      setFirebaseError(err.message || "Unable to connect to room.");
    } finally {
      setLoadingRoom(false);
    }
  }

  async function addTask() {
    if (!draft.title.trim() || !db || !roomId) return;

    try {
      await addDoc(collection(db, "rooms", roomId, "tasks"), {
        title: draft.title.trim(),
        owner: draft.owner,
        difficulty: draft.difficulty,
        notes: draft.notes.trim(),
        completed: false,
        completedAt: null,
        notesLocked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setDraft({ title: "", notes: "", owner: myOwner, difficulty: 3 });
    } catch (err) {
      setFirebaseError(err.message || "Unable to add task.");
    }
  }

  async function toggleTask(task) {
    if (!db || !roomId) return;

    const currentNotes = getTaskNoteValue(task);
    if (!task.completed && !currentNotes.trim()) return;

    try {
      const payload = {
        completed: !task.completed,
        completedAt: !task.completed ? new Date().toISOString() : null,
        notesLocked: !task.completed,
        updatedAt: serverTimestamp(),
      };

      if (currentNotes !== task.notes) {
        payload.notes = currentNotes;
      }

      await updateDoc(doc(db, "rooms", roomId, "tasks", task.id), payload);

      setNoteDrafts((prev) => {
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
    } catch (err) {
      setFirebaseError(err.message || "Unable to update task.");
    }
  }

  async function updateTask(task, field, value) {
    if (!db || !roomId) return;
    if (field === "notes" && task.notesLocked) return;

    try {
      await updateDoc(doc(db, "rooms", roomId, "tasks", task.id), {
        [field]: value,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setFirebaseError(err.message || "Unable to save changes.");
    }
  }

  async function deleteTask(taskId) {
    if (!db || !roomId) return;

    try {
      await deleteDoc(doc(db, "rooms", roomId, "tasks", taskId));
      setNoteDrafts((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
    } catch (err) {
      setFirebaseError(err.message || "Unable to delete task.");
    }
  }

  async function updateRoomSetting(key, value) {
    if (!db || !roomId) return;

    try {
      await updateDoc(doc(db, "rooms", roomId), {
        [key]: value,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setFirebaseError(err.message || "Unable to update room setting.");
    }
  }

  async function renamePlayer(key, value) {
    if (!db || !roomId || !value.trim()) return;

    const oldName = settings[key];
    const newName = value.trim();

    try {
      await updateRoomSetting(key, newName);
      const affectedTasks = tasks.filter((task) => task.owner === oldName);

      await Promise.all(
        affectedTasks.map((task) =>
          updateDoc(doc(db, "rooms", roomId, "tasks", task.id), {
            owner: newName,
            updatedAt: serverTimestamp(),
          })
        )
      );
    } catch (err) {
      setFirebaseError(err.message || "Unable to rename player.");
    }
  }

  async function resetRoom() {
    if (!db || !roomId) return;

    try {
      await setDoc(
        doc(db, "rooms", roomId),
        {
          ...starterRoomSettings,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await Promise.all(
        tasks.map((task) => deleteDoc(doc(db, "rooms", roomId, "tasks", task.id)))
      );

      for (const task of starterTasks) {
        await addDoc(collection(db, "rooms", roomId, "tasks"), {
          ...task,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setNoteDrafts({});
    } catch (err) {
      setFirebaseError(err.message || "Unable to reset room.");
    }
  }

  async function copyShareLink() {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (!connected) {
    return (
      <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#1e293b,_#020617_55%)] p-4 text-slate-100 md:p-8">
        <div className="mx-auto max-w-3xl pt-10">
          <Card className="rounded-3xl border-white/10 bg-white/5 shadow-2xl backdrop-blur">
            <CardContent className="p-6 md:p-8">
              <div className="mb-8 flex items-center gap-3 text-slate-300">
                <Swords className="h-6 w-6" />
                <span className="text-sm uppercase tracking-[0.25em]">
                  Realtime two-player setup
                </span>
              </div>

              <h1 className="text-4xl font-bold text-white md:text-5xl">
                Shared Execution Arena
              </h1>

              <p className="mt-3 max-w-2xl text-slate-300">
                Create one private room, pick your side, and share the invite link
                with your friend so both of you see the same board update live.
              </p>

              {!firebaseReady && (
                <div className="mt-6 rounded-2xl border border-amber-400/20 bg-amber-500/10 p-4 text-sm text-amber-100">
                  <div className="mb-1 font-medium">Firebase is not configured yet.</div>
                  Add your VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN,
                  VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_STORAGE_BUCKET,
                  VITE_FIREBASE_MESSAGING_SENDER_ID, and VITE_FIREBASE_APP_ID
                  environment variables before connecting.
                </div>
              )}

              <div className="mt-8 grid gap-4 md:grid-cols-[1.5fr_1fr]">
                <LabeledField label="Room code">
                  <Input
                    value={roomForm.roomId}
                    onChange={(e) =>
                      setRoomForm((s) => ({
                        ...s,
                        roomId: sanitizeRoomId(e.target.value),
                      }))
                    }
                    placeholder="zach-vs-friend"
                    className="border-white/10 bg-black/20 text-white placeholder:text-slate-500"
                  />
                </LabeledField>

                <LabeledField label="I am">
                  <select
                    value={roomForm.identity}
                    onChange={(e) =>
                      setRoomForm((s) => ({ ...s, identity: e.target.value }))
                    }
                    className="h-10 rounded-xl border border-white/10 bg-black/20 px-3 text-white outline-none"
                  >
                    <option value="A">Player one</option>
                    <option value="B">Player two</option>
                  </select>
                </LabeledField>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Button
                  onClick={createOrJoinRoom}
                  disabled={loadingRoom || !roomForm.roomId || !firebaseReady}
                  className="rounded-xl"
                >
                  {loadingRoom ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Users className="mr-2 h-4 w-4" />
                  )}
                  Create or join room
                </Button>
              </div>

              {firebaseError && (
                <div className="mt-4 text-sm text-rose-300">{firebaseError}</div>
              )}

              <div className="mt-8 grid gap-4 md:grid-cols-3">
                <InfoCard
                  title="1. Create one room"
                  text="Use one shared room code for both of you."
                />
                <InfoCard
                  title="2. Pick opposite sides"
                  text="You take Player one, your friend opens the invite link as Player two."
                />
                <InfoCard
                  title="3. Compete live"
                  text="All tasks, notes, and completions sync instantly through Firestore."
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top,_#1e293b,_#020617_55%)] p-4 text-slate-100 md:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <Card className="rounded-3xl border-white/10 bg-white/5 shadow-2xl backdrop-blur">
            <CardContent className="p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <div className="mb-2 flex items-center gap-2 text-slate-300">
                    <Swords className="h-5 w-5" />
                    <span className="text-sm uppercase tracking-[0.2em]">
                      {settings.roomName}
                    </span>
                  </div>
                  <h1 className="text-3xl font-bold tracking-tight text-white md:text-5xl">
                    Shared Execution Arena
                  </h1>
                  <p className="mt-2 max-w-2xl text-slate-300">
                    Live two-player accountability room. Tasks, notes, and completions
                    sync in real time.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Badge className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-200">
                    Today leader: {leaderToday}
                  </Badge>
                  <Badge className="rounded-full bg-amber-500/15 px-3 py-1 text-amber-200">
                    Week leader: {leaderWeek}
                  </Badge>
                  <Badge className="rounded-full bg-white/10 px-3 py-1 text-slate-200">
                    Room: {roomId}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-white/10 bg-white/5 shadow-2xl backdrop-blur">
            <CardContent className="grid h-full grid-cols-2 gap-3 p-4">
              <StatCard
                icon={Trophy}
                label="Today"
                value={`${stats[leaderToday].todayPoints} pts`}
                sub={`${leaderToday} is ahead`}
              />
              <StatCard
                icon={BarChart3}
                label="This Week"
                value={`${stats[leaderWeek].weekPoints} pts`}
                sub={`${leaderWeek} is ahead`}
              />
              <StatCard
                icon={Flame}
                label="Penalty"
                value={settings.weeklyPenalty}
                sub="Weekly stake"
                compact
              />
              <StatCard
                icon={Target}
                label="Easy Task Cap"
                value={String(settings.easyTaskCap)}
                sub="per person per day"
                compact
              />
            </CardContent>
          </Card>
        </div>

        {firebaseError && (
          <div className="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">
            {firebaseError}
          </div>
        )}

        <Tabs defaultValue="board" className="space-y-4">
          <TabsList className="grid w-full grid-cols-4 rounded-2xl bg-white/5 p-1">
            <TabsTrigger value="board" className="rounded-xl">
              Board
            </TabsTrigger>
            <TabsTrigger value="feed" className="rounded-xl">
              Feed
            </TabsTrigger>
            <TabsTrigger value="stats" className="rounded-xl">
              Stats
            </TabsTrigger>
            <TabsTrigger value="settings" className="rounded-xl">
              Settings
            </TabsTrigger>
          </TabsList>

          <TabsContent value="board" className="space-y-4">
            <Card className="rounded-3xl border-white/10 bg-white/5 backdrop-blur">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Plus className="h-5 w-5" />
                  Add task as {myOwner}
                </CardTitle>
              </CardHeader>

              <CardContent className="grid gap-3 md:grid-cols-[1.5fr_1.2fr_0.9fr_0.8fr_auto]">
                <Input
                  value={draft.title}
                  onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                  placeholder="Declare a real task before doing it"
                  className="border-white/10 bg-black/20 text-white placeholder:text-slate-400"
                />
                <Textarea
                  value={draft.notes}
                  onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
                  placeholder="What counts as proof or what did you actually complete?"
                  className="min-h-[44px] border-white/10 bg-black/20 text-white placeholder:text-slate-400"
                />
                <select
                  value={draft.owner}
                  onChange={(e) => setDraft((d) => ({ ...d, owner: e.target.value }))}
                  className="rounded-xl border border-white/10 bg-black/20 px-3 text-white outline-none"
                >
                  {players.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <select
                  value={draft.difficulty}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, difficulty: Number(e.target.value) }))
                  }
                  className="rounded-xl border border-white/10 bg-black/20 px-3 text-white outline-none"
                >
                  {Object.entries(difficultyMap).map(([value, meta]) => (
                    <option key={value} value={value}>
                      {meta.label} · {meta.points} pts
                    </option>
                  ))}
                </select>
                <Button onClick={addTask} className="rounded-xl">
                  Add
                </Button>
              </CardContent>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <PlayerPanel
                owner={settings.userA}
                accent={ownerColors.a}
                tasks={tasks}
                myOwner={myOwner}
                stats={stats}
                noteDrafts={noteDrafts}
                setNoteDrafts={setNoteDrafts}
                saveTaskNotes={saveTaskNotes}
                toggleTask={toggleTask}
                deleteTask={deleteTask}
              />
              <PlayerPanel
                owner={settings.userB}
                accent={ownerColors.b}
                tasks={tasks}
                myOwner={myOwner}
                stats={stats}
                noteDrafts={noteDrafts}
                setNoteDrafts={setNoteDrafts}
                saveTaskNotes={saveTaskNotes}
                toggleTask={toggleTask}
                deleteTask={deleteTask}
              />
            </div>
          </TabsContent>

          <TabsContent value="feed">
            <Card className="rounded-3xl border-white/10 bg-white/5 backdrop-blur">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-white">
                  <Clock3 className="h-5 w-5" />
                  Live completion feed
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {activity.length === 0 && (
                    <div className="text-slate-400">No completed tasks yet.</div>
                  )}
                  {activity.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-white/10 bg-black/20 p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-white">
                            {item.owner} completed “{item.title}”
                          </div>
                          <div className="mt-1 text-sm text-slate-400">
                            {formatRelative(item.completedAt)}
                          </div>
                          {item.notes?.trim() && (
                            <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-slate-200">
                              {item.notes}
                            </div>
                          )}
                        </div>
                        <div className="text-right">
                          <div className="font-semibold text-emerald-300">
                            +{pointsForTask(item)} pts
                          </div>
                          <div className="text-xs text-slate-400">
                            {difficultyMap[item.difficulty].label}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="stats">
            <div className="grid gap-4 lg:grid-cols-2">
              {players.map((owner) => (
                <Card
                  key={owner}
                  className="rounded-3xl border-white/10 bg-white/5 backdrop-blur"
                >
                  <CardHeader>
                    <CardTitle className="text-white">{owner} analytics</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <StatMini label="Today Points" value={stats[owner].todayPoints} large />
                      <StatMini label="Week Points" value={stats[owner].weekPoints} large />
                      <StatMini
                        label="Avg Diff (Week)"
                        value={stats[owner].avgDifficultyWeek.toFixed(1)}
                        large
                      />
                      <StatMini
                        label="Easy Tasks Today"
                        value={stats[owner].lowValueCountToday}
                        large
                      />
                    </div>

                    <Separator className="bg-white/10" />

                    <div className="rounded-2xl border border-amber-400/20 bg-amber-500/10 p-4 text-sm text-amber-100">
                      <div className="mb-1 flex items-center gap-2 font-medium">
                        <AlertTriangle className="h-4 w-4" />
                        Escalation note
                      </div>
                      {settings.escalationEnabled ? (
                        <span>
                          Weekly average difficulty can become next week’s minimum
                          standard so both of you keep leveling up.
                        </span>
                      ) : (
                        <span>Escalation is currently turned off.</span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="settings">
            <Card className="rounded-3xl border-white/10 bg-white/5 backdrop-blur">
              <CardHeader>
                <CardTitle className="text-white">Room settings</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 md:grid-cols-2">
                <LabeledField label="Room name">
                  <Input
                    value={settings.roomName}
                    onChange={(e) => updateRoomSetting("roomName", e.target.value)}
                    className="border-white/10 bg-black/20 text-white"
                  />
                </LabeledField>

                <LabeledField label="Your side">
                  <select
                    value={identity}
                    onChange={(e) => setIdentity(e.target.value)}
                    className="h-10 rounded-xl border border-white/10 bg-black/20 px-3 text-white outline-none"
                  >
                    <option value="A">Player one</option>
                    <option value="B">Player two</option>
                  </select>
                </LabeledField>

                <LabeledField label="Player one name">
                  <Input
                    value={settings.userA}
                    onChange={(e) => renamePlayer("userA", e.target.value)}
                    className="border-white/10 bg-black/20 text-white"
                  />
                </LabeledField>

                <LabeledField label="Player two name">
                  <Input
                    value={settings.userB}
                    onChange={(e) => renamePlayer("userB", e.target.value)}
                    className="border-white/10 bg-black/20 text-white"
                  />
                </LabeledField>

                <LabeledField label="Weekly penalty">
                  <Input
                    value={settings.weeklyPenalty}
                    onChange={(e) => updateRoomSetting("weeklyPenalty", e.target.value)}
                    className="border-white/10 bg-black/20 text-white"
                  />
                </LabeledField>

                <LabeledField label="Easy task cap per day">
                  <Input
                    type="number"
                    value={settings.easyTaskCap}
                    onChange={(e) =>
                      updateRoomSetting("easyTaskCap", Number(e.target.value) || 0)
                    }
                    className="border-white/10 bg-black/20 text-white"
                  />
                </LabeledField>

                <div className="rounded-2xl border border-white/10 bg-black/20 p-4 md:col-span-2">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-medium text-white">Escalation mode</div>
                      <div className="text-sm text-slate-400">
                        Raise standards weekly instead of farming easy wins.
                      </div>
                    </div>
                    <Checkbox
                      checked={settings.escalationEnabled}
                      onCheckedChange={(checked) =>
                        updateRoomSetting("escalationEnabled", Boolean(checked))
                      }
                    />
                  </div>
                  <div className="text-sm text-slate-300">
                    Suggested house rules: declare tasks before completion, require
                    written notes before claiming points, and lock those notes after
                    completion.
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-black/20 p-4 md:col-span-2">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <div className="font-medium text-white">Invite your friend</div>
                      <div className="text-sm text-slate-400">
                        Share this link so they join the same room on the opposite side.
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        onClick={copyShareLink}
                        className="rounded-xl bg-white/10 text-white hover:bg-white/20"
                      >
                        <Link2 className="mr-2 h-4 w-4" />
                        {copied ? "Copied" : "Copy invite link"}
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={resetRoom}
                        className="rounded-xl bg-white/10 text-white hover:bg-white/20"
                      >
                        <RefreshCcw className="mr-2 h-4 w-4" />
                        Reset room
                      </Button>
                    </div>
                  </div>

                  {shareUrl && (
                    <div className="mt-3 break-all rounded-xl border border-white/10 bg-white/5 p-3 text-sm text-slate-300">
                      {shareUrl}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function PlayerPanel({
  owner,
  accent,
  tasks,
  myOwner,
  stats,
  noteDrafts,
  setNoteDrafts,
  saveTaskNotes,
  toggleTask,
  deleteTask,
}) {
  const ownerTasks = tasks.filter((t) => t.owner === owner);
  const progress = ownerTasks.length
    ? (ownerTasks.filter((t) => t.completed).length / ownerTasks.length) * 100
    : 0;

  return (
    <Card className="rounded-3xl border-white/10 bg-white/5 shadow-xl backdrop-blur">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-xl text-white">{owner}</CardTitle>
          <Badge className={`${accent} border`}>{stats[owner].todayPoints} pts today</Badge>
        </div>
        <Progress value={progress} className="h-2" />
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-2 text-sm">
          <StatMini label="Today" value={stats[owner].completedTodayCount} />
          <StatMini label="Week" value={stats[owner].completedWeekCount} />
          <StatMini label="Open" value={stats[owner].openTasks} />
        </div>

        <ScrollArea className="h-[420px] pr-2">
          <div className="space-y-3">
            {ownerTasks.length === 0 && (
              <div className="rounded-2xl border border-dashed border-white/10 p-4 text-sm text-slate-400">
                No tasks yet.
              </div>
            )}

            {ownerTasks.map((task) => {
              const noteValue = noteDrafts[task.id] ?? task.notes ?? "";
              const missingNotes = !task.completed && !noteValue.trim();
              const isMine = task.owner === myOwner;

              return (
                <div
                  key={task.id}
                  className={`rounded-2xl border p-3 ${
                    task.completed
                      ? "border-emerald-400/30 bg-emerald-500/10"
                      : "border-white/10 bg-black/20"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={task.completed}
                      onCheckedChange={() => toggleTask(task)}
                      className="mt-1"
                    />

                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div
                            className={`font-medium ${
                              task.completed
                                ? "text-emerald-200 line-through"
                                : "text-white"
                            }`}
                          >
                            {task.title}
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                            <Badge
                              variant="secondary"
                              className="rounded-full bg-white/10 text-slate-200"
                            >
                              {difficultyMap[task.difficulty].label}
                            </Badge>
                            <Badge
                              variant="secondary"
                              className="rounded-full bg-white/10 text-slate-200"
                            >
                              {pointsForTask(task)} pts
                            </Badge>
                            {task.completedAt && <span>Done {formatRelative(task.completedAt)}</span>}
                            {task.notesLocked && (
                              <Badge
                                variant="secondary"
                                className="rounded-full bg-amber-500/15 text-amber-200"
                              >
                                <Lock className="mr-1 h-3 w-3" />
                                Notes locked
                              </Badge>
                            )}
                            {isMine && (
                              <Badge
                                variant="secondary"
                                className="rounded-full bg-blue-500/15 text-blue-200"
                              >
                                You
                              </Badge>
                            )}
                          </div>
                        </div>

                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-slate-400 hover:text-red-300"
                          onClick={() => deleteTask(task.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-slate-400">
                          <FileText className="h-3.5 w-3.5" />
                          Validation notes
                        </div>

                        <Textarea
                          value={noteValue}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [task.id]: e.target.value,
                            }))
                          }
                          onBlur={() => saveTaskNotes(task)}
                          readOnly={task.notesLocked}
                          placeholder="Explain what you did before claiming the points. Example: completed 20 practice problems, checked 4 mistakes, and summarized the weak spots."
                          className={`min-h-[110px] border-white/10 bg-black/20 text-white placeholder:text-slate-500 ${
                            task.notesLocked ? "opacity-80" : ""
                          }`}
                        />

                        {missingNotes && (
                          <div className="text-xs text-amber-300">
                            Add notes before this can be marked complete.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

function StatCard({ icon: Icon, label, value, sub, compact = false }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
      <div className="mb-2 flex items-center gap-2 text-slate-300">
        <Icon className="h-4 w-4" />
        <span className="text-xs uppercase tracking-wider">{label}</span>
      </div>
      <div className={`font-semibold text-white ${compact ? "text-base" : "text-2xl"}`}>
        {value}
      </div>
      <div className="mt-1 text-xs text-slate-400">{sub}</div>
    </div>
  );
}

function StatMini({ label, value, large = false }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
      <div className="text-xs uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`mt-1 font-semibold text-white ${large ? "text-2xl" : "text-lg"}`}>
        {value}
      </div>
    </div>
  );
}

function LabeledField({ label, children }) {
  return (
    <label className="space-y-2">
      <div className="text-sm font-medium text-slate-300">{label}</div>
      {children}
    </label>
  );
}

function InfoCard({ title, text }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
      <div className="font-medium text-white">{title}</div>
      <div className="mt-1 text-sm text-slate-400">{text}</div>
    </div>
  );
}