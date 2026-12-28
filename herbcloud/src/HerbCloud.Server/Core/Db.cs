using System.Collections.Concurrent;
using System.Data;
using System.Globalization;
using System.Reflection;
using Microsoft.Data.Sqlite;

namespace HerbCloud.Server.Core;

public sealed class Row(SqliteDataReader r)
{
    public string Str(string c) => r.GetString(r.GetOrdinal(c));
    public string? StrN(string c) { var i = r.GetOrdinal(c); return r.IsDBNull(i) ? null : r.GetString(i); }
    public long Long(string c) { var i = r.GetOrdinal(c); return r.IsDBNull(i) ? 0 : r.GetInt64(i); }
    public long? LongN(string c) { var i = r.GetOrdinal(c); return r.IsDBNull(i) ? null : r.GetInt64(i); }
    public int Int(string c) => (int)Long(c);
    public bool Bool(string c) => Long(c) != 0;
}

/// <summary>SQLite. 값은 언제나 매개변수로만 넣어요 (글자를 이어 붙여 SQL을 만들지 않아요).</summary>
public sealed class Db
{
    string? _cs;
    public string? FilePath { get; private set; }
    static readonly ConcurrentDictionary<Type, PropertyInfo[]> Props = new();
    readonly SemaphoreSlim _write = new(1, 1);

    static Db() => SQLitePCL.Batteries_V2.Init();

    static string Cs(string path, SqliteOpenMode mode, bool pool = true) => new SqliteConnectionStringBuilder
    { DataSource = path, Mode = mode, Pooling = pool, DefaultTimeout = 30, ForeignKeys = true }.ToString();

    public void Attach(string path)
    {
        FilePath = path;
        _cs = Cs(path, SqliteOpenMode.ReadWriteCreate);
        using var c = Open();
        Run(c, null, "PRAGMA journal_mode=WAL");
        Schema.Migrate(c);
    }

    /// <summary>비상용 명령에서: 자료 버전을 올리지 않고 열기만</summary>
    public void AttachRaw(string path) { if (!File.Exists(path)) throw HcException.NotFound("데이터베이스 파일이 없어요: " + path); FilePath = path; _cs = Cs(path, SqliteOpenMode.ReadWrite); }
    public void Detach() { _cs = null; FilePath = null; SqliteConnection.ClearAllPools(); }
    public bool Attached => _cs != null;

    public SqliteConnection Open()
    {
        var c = new SqliteConnection(_cs ?? throw HcException.Offline());
        c.Open();
        Run(c, null, "PRAGMA synchronous=FULL; PRAGMA temp_store=MEMORY;");
        return c;
    }

    static SqliteCommand Cmd(SqliteConnection c, SqliteTransaction? t, string sql, object? args)
    {
        var cmd = c.CreateCommand(); cmd.CommandText = sql; cmd.Transaction = t;
        if (args != null)
            foreach (var p in Props.GetOrAdd(args.GetType(), x => x.GetProperties()))
            {
                var v = p.GetValue(args);
                if (v is bool b) v = b ? 1L : 0L;
                if (v is DateTimeOffset d) v = d.ToUnixTimeMilliseconds();
                cmd.Parameters.AddWithValue("$" + p.Name, v ?? DBNull.Value);
            }
        return cmd;
    }

    public static int Run(SqliteConnection c, SqliteTransaction? t, string sql, object? args = null)
    { using var cmd = Cmd(c, t, sql, args); return cmd.ExecuteNonQuery(); }

    public static T Val<T>(SqliteConnection c, SqliteTransaction? t, string sql, object? args = null)
    {
        using var cmd = Cmd(c, t, sql, args);
        var v = cmd.ExecuteScalar();
        if (v is null or DBNull) return default!;
        var u = Nullable.GetUnderlyingType(typeof(T)) ?? typeof(T);
        return (T)Convert.ChangeType(v, u, CultureInfo.InvariantCulture);
    }

    public static List<T> List<T>(SqliteConnection c, SqliteTransaction? t, string sql, object? args, Func<Row, T> map)
    {
        using var cmd = Cmd(c, t, sql, args);
        using var r = cmd.ExecuteReader();
        var row = new Row(r); var l = new List<T>();
        while (r.Read()) l.Add(map(row));
        return l;
    }

    public List<T> Query<T>(string sql, object? args, Func<Row, T> map) { using var c = Open(); return List(c, null, sql, args, map); }
    public T? One<T>(string sql, object? args, Func<Row, T> map) where T : class { using var c = Open(); return List(c, null, sql, args, map).FirstOrDefault(); }
    public T Scalar<T>(string sql, object? args = null) { using var c = Open(); return Val<T>(c, null, sql, args); }

    /// <summary>쓰기는 한 번에 하나씩 (SQLite 잠금 싸움을 막아요)</summary>
    public int Exec(string sql, object? args = null)
    {
        _write.Wait();
        try { using var c = Open(); return Run(c, null, sql, args); } finally { _write.Release(); }
    }

    public T Tx<T>(Func<SqliteConnection, SqliteTransaction, T> f)
    {
        _write.Wait();
        try
        {
            using var c = Open();
            using var t = c.BeginTransaction(IsolationLevel.Serializable);
            var r = f(c, t);
            t.Commit();
            return r;
        }
        finally { _write.Release(); }
    }
    public void Tx(Action<SqliteConnection, SqliteTransaction> f) => Tx((c, t) => { f(c, t); return 0; });

    /// <summary>쓰는 중에도 앞뒤가 맞는 사본을 만들어요.</summary>
    public void BackupTo(string file)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        if (File.Exists(file)) File.Delete(file);
        using var src = Open();
        using (var dst = new SqliteConnection(Cs(file, SqliteOpenMode.ReadWriteCreate, false)))
        {
            dst.Open();
            src.BackupDatabase(dst);
            Run(dst, null, "PRAGMA journal_mode=DELETE");
        }
    }

    /// <summary>DB 파일이 멀쩡한지 + 버전. 우리 DB가 아니면 null</summary>
    public static (bool ok, int version, string detail) Inspect(string file)
    {
        try
        {
            using var c = new SqliteConnection(Cs(file, SqliteOpenMode.ReadOnly, false));
            c.Open();
            var v = Val<int>(c, null, "PRAGMA user_version");
            var app = Val<int>(c, null, "PRAGMA application_id");
            var chk = Val<string>(c, null, "PRAGMA integrity_check(1)");
            if (app != Schema.AppId) return (false, v, "HerbCloud 데이터베이스가 아니에요.");
            return (chk == "ok", v, chk);
        }
        catch (SqliteException e) { return (false, 0, e.Message); }
    }
}

public static class Schema
{
    public const int AppId = 0x48435244; // HCRD
    public static int Version => Steps.Length;

    /// <summary>뒤에 더하기만 해요. 이미 나간 버전의 줄은 절대 고치지 않아요.</summary>
    static readonly string[] Steps =
    [
        """
        CREATE TABLE settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE users(
          id INTEGER PRIMARY KEY AUTOINCREMENT, login TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN('owner','admin','staff','personal')), pw TEXT NOT NULL,
          must_change INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0, quota INTEGER,
          smb_name TEXT, smb_on INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_login INTEGER);
        CREATE TABLE sessions(
          id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, idle_ms INTEGER NOT NULL, ip TEXT, ua TEXT);
        CREATE TABLE login_fails(key TEXT PRIMARY KEY, count INTEGER NOT NULL, last INTEGER NOT NULL, until INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE spaces(
          id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN('private','shared','admin')),
          root TEXT NOT NULL UNIQUE, owner_id INTEGER REFERENCES users(id), smb_share TEXT, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
        CREATE TABLE perms(space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE, subject TEXT NOT NULL,
          r INTEGER NOT NULL, w INTEGER NOT NULL, d INTEGER NOT NULL, PRIMARY KEY(space_id, subject));
        CREATE TABLE files(
          space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE, path TEXT NOT NULL, parent TEXT NOT NULL, name TEXT NOT NULL,
          norm TEXT NOT NULL, jamo TEXT NOT NULL, cho TEXT NOT NULL, ext TEXT NOT NULL, kind TEXT NOT NULL, is_dir INTEGER NOT NULL,
          size INTEGER NOT NULL, mtime INTEGER NOT NULL, added_at INTEGER NOT NULL, added_by INTEGER, PRIMARY KEY(space_id, path)) WITHOUT ROWID;
        CREATE INDEX files_parent ON files(space_id, parent);
        CREATE INDEX files_mtime ON files(is_dir, mtime DESC);
        CREATE INDEX files_added ON files(is_dir, added_at DESC);
        CREATE INDEX files_kind ON files(kind, mtime DESC);
        CREATE INDEX files_size ON files(is_dir, size);
        CREATE TABLE favorites(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, space_id INTEGER NOT NULL, path TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(user_id, space_id, path));
        CREATE TABLE recents(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, space_id INTEGER NOT NULL, path TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(user_id, space_id, path));
        CREATE TABLE trash(id TEXT PRIMARY KEY, space_id INTEGER NOT NULL, path TEXT NOT NULL, name TEXT NOT NULL, is_dir INTEGER NOT NULL, size INTEGER NOT NULL, count INTEGER NOT NULL, user_id INTEGER, at INTEGER NOT NULL, reason TEXT);
        CREATE TABLE shares(
          id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE, space_id INTEGER NOT NULL, path TEXT NOT NULL, name TEXT NOT NULL, is_dir INTEGER NOT NULL,
          user_id INTEGER NOT NULL REFERENCES users(id), created_at INTEGER NOT NULL, expires_at INTEGER, can_download INTEGER NOT NULL, audience TEXT, revoked INTEGER NOT NULL DEFAULT 0, opens INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE uploads(
          id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, space_id INTEGER NOT NULL, dir TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL,
          mtime INTEGER, conflict TEXT NOT NULL, expect_mtime INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
        CREATE TABLE activity(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, user_id INTEGER, user_name TEXT, ip TEXT, action TEXT NOT NULL, space_id INTEGER, path TEXT, detail TEXT, ok INTEGER NOT NULL DEFAULT 1);
        CREATE INDEX activity_at ON activity(at DESC);
        CREATE INDEX activity_user ON activity(user_id, at DESC);
        CREATE TABLE tokens(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, scope TEXT NOT NULL, spaces TEXT, created_at INTEGER NOT NULL, expires_at INTEGER, last_used INTEGER, revoked INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE backup_plans(id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN('settings','folders','full')), target TEXT NOT NULL, volume TEXT, spaces TEXT, schedule TEXT NOT NULL, keep INTEGER NOT NULL DEFAULT 14, on_ INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, last_at INTEGER, last_ok INTEGER, last_msg TEXT);
        CREATE TABLE backup_runs(id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id TEXT, name TEXT, at INTEGER NOT NULL, ended_at INTEGER, state TEXT NOT NULL, snapshot TEXT, files INTEGER NOT NULL DEFAULT 0, new_files INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0, new_bytes INTEGER NOT NULL DEFAULT 0, message TEXT);
        CREATE TABLE notices(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, level TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
        """,
    ];

    public static void Migrate(SqliteConnection c)
    {
        var v = Db.Val<int>(c, null, "PRAGMA user_version");
        if (v > Version) throw new HcException(500, "db_newer", $"이 저장소는 더 새로운 HerbCloud(자료 버전 {v})에서 쓰던 거예요. 이 PC의 HerbCloud(자료 버전 {Version})를 새 버전으로 올려 주세요.");
        while (v < Version)
        {
            using var t = c.BeginTransaction();
            Db.Run(c, t, Steps[v]);
            v++;
            Db.Run(c, t, $"PRAGMA user_version={v}; PRAGMA application_id={AppId};");
            t.Commit();
        }
    }
}
