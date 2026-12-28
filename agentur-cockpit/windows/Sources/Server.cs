// Startet den Server des Cockpits und spricht mit ihm: je Zeile eine Nachricht in JSON.
//   Server -> Programm: Zeilen mit „@cockpit “ davor, alles andere kommt ins Protokoll
//   Programm -> Server: Zeilen auf der Standardeingabe; wird sie geschlossen, beendet sich der Server
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Cockpit
{
    sealed class Server
    {
        const string Mark = "@cockpit ";
        public event Action<string, Message> Received;
        /// Ende des Servers: Rueckgabewert und ob es gewollt war
        public event Action<int, bool> Ended;
        readonly SynchronizationContext ui;
        readonly Dictionary<int, TaskCompletionSource<Message>> waiting = new Dictionary<int, TaskCompletionSource<Message>>();
        Process process;
        bool stopping;
        int nextId = 1;

        public Server(SynchronizationContext ui) { this.ui = ui; }
        public bool IsRunning => process != null && !process.HasExited;
        public int Pid => IsRunning ? process.Id : 0;

        public void Start(string program, string arguments, IDictionary<string, string> environment)
        {
            var info = new ProcessStartInfo(program, arguments)
            {
                UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
                StandardOutputEncoding = new UTF8Encoding(false), StandardErrorEncoding = new UTF8Encoding(false),
            };
            info.EnvironmentVariables.Remove("NODE_OPTIONS");
            foreach (var pair in environment) info.EnvironmentVariables[pair.Key] = pair.Value;
            var child = new Process { StartInfo = info, EnableRaisingEvents = true };
            child.OutputDataReceived += (_, e) => { if (e.Data != null) ui.Post(__ => Take(e.Data), null); };
            child.ErrorDataReceived += (_, e) => { if (!string.IsNullOrWhiteSpace(e.Data)) Log.Write("Server: " + e.Data); };
            child.Exited += (_, __) =>
            {
                child.WaitForExit(); // auch die letzten Zeilen abwarten
                var code = child.ExitCode;
                ui.Post(___ => Finish(child, code), null);
            };
            stopping = false;
            child.Start();
            Family.Add(child);
            process = child;
            child.BeginOutputReadLine();
            child.BeginErrorReadLine();
        }

        void Take(string line)
        {
            if (!line.StartsWith(Mark, StringComparison.Ordinal)) { if (line.Trim() != "") Log.Write("Server: " + line); return; }
            var message = Message.Read(line.Substring(Mark.Length));
            if (message == null) return;
            if (message.Text("typ") != "antwort") { Received?.Invoke(message.Text("typ"), message); return; }
            if (!waiting.TryGetValue(message.Number("id"), out var one)) return;
            waiting.Remove(message.Number("id"));
            if (message.Text("fehler") != "") one.TrySetException(new Failure(message.Text("fehler"))); else one.TrySetResult(message);
        }

        void Finish(Process child, int code)
        {
            if (child != process) return;
            process = null;
            foreach (var one in waiting.Values) one.TrySetException(new Failure(Texts.T("Das Cockpit wurde beendet.")));
            waiting.Clear();
            Ended?.Invoke(code, stopping);
        }

        public void Send(string kind, Message data = null)
        {
            if (!IsRunning) return;
            var message = data ?? new Message();
            message["typ"] = kind;
            var bytes = Encoding.UTF8.GetBytes(Message.Write(message) + "\n");
            try { process.StandardInput.BaseStream.Write(bytes, 0, bytes.Length); process.StandardInput.BaseStream.Flush(); }
            catch (Exception e) when (e is System.IO.IOException || e is InvalidOperationException || e is ObjectDisposedException) { Log.Write("Leitung: " + e.Message); }
        }

        public async Task<Message> Ask(string kind, Message data = null, int seconds = 10)
        {
            var one = new TaskCompletionSource<Message>();
            var id = nextId++;
            waiting[id] = one;
            var message = data ?? new Message();
            message["id"] = id;
            Send(kind, message);
            if (await Task.WhenAny(one.Task, Task.Delay(seconds * 1000)) != one.Task)
            {
                waiting.Remove(id);
                throw new Failure(Texts.T("Das Cockpit antwortet nicht."));
            }
            return await one.Task;
        }

        /// Leitung schliessen: Der Server raeumt auf und endet von selbst. Haengt er, wird er beendet.
        public async Task Stop()
        {
            var child = process;
            if (child == null) return;
            stopping = true;
            try { child.StandardInput.Close(); } catch (Exception e) when (e is System.IO.IOException || e is InvalidOperationException) { }
            for (var i = 0; i < 30 && !child.HasExited; i++) await Task.Delay(100);
            try { if (!child.HasExited) child.Kill(); } catch (Exception e) when (e is InvalidOperationException || e is System.ComponentModel.Win32Exception) { }
        }
    }

    /// Alles, was das Programm startet, endet spaetestens mit ihm: auch wenn es im Task-Manager beendet wird.
    static class Family
    {
        [StructLayout(LayoutKind.Sequential)] struct Limits { public long A, B; public uint Flags; public UIntPtr C, D; public uint E; public UIntPtr F; public uint G, H; public ulong I, J, K, L, M, N; public UIntPtr O, P, Q, R; }
        [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr security, string name);
        [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits limits, int size);
        [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
        static readonly IntPtr job = Create();

        static IntPtr Create()
        {
            var limits = new Limits { Flags = 0x2000 }; // KILL_ON_JOB_CLOSE
            var handle = CreateJobObject(IntPtr.Zero, null);
            return SetInformationJobObject(handle, 9, ref limits, Marshal.SizeOf(typeof(Limits))) ? handle : IntPtr.Zero;
        }

        public static void Add(Process child) { if (job == IntPtr.Zero || !AssignProcessToJobObject(job, child.Handle)) Log.Write("Der Server laeuft ausserhalb der Gruppe."); }
    }
}
