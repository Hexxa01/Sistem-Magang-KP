import 'package:flutter/material.dart';

import 'api.dart';
import 'catalog.dart';
import 'main.dart';

const roleNames = {
  'tourist': 'Wisatawan',
  'pokdarwis': 'Pokdarwis',
  'umkm': 'UMKM',
  'guide': 'Pemandu wisata',
  'admin': 'Super Admin',
};

class ActionForm extends StatefulWidget {
  const ActionForm({
    super.key,
    required this.fields,
    required this.label,
    required this.submit,
  });
  final List<Widget> fields;
  final String label;
  final Future<String> Function() submit;
  @override
  State<ActionForm> createState() => _ActionFormState();
}

class _ActionFormState extends State<ActionForm> {
  bool busy = false;
  String message = '';
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      for (final field in widget.fields)
        Padding(padding: const EdgeInsets.only(bottom: 12), child: field),
      FilledButton(
        onPressed: busy
            ? null
            : () async {
                setState(() {
                  busy = true;
                  message = '';
                });
                try {
                  final result = await widget.submit();
                  if (mounted) setState(() => message = result);
                } catch (e) {
                  if (mounted) setState(() => message = readable(e));
                } finally {
                  if (mounted) setState(() => busy = false);
                }
              },
        child: Text(busy ? 'Memproses…' : widget.label),
      ),
      if (message.isNotEmpty) Semantics(liveRegion: true, child: Text(message)),
    ],
  );
}

class AccountPage extends StatefulWidget {
  const AccountPage({super.key, required this.api});
  final Api api;
  @override
  State<AccountPage> createState() => _AccountPageState();
}

class _AccountPageState extends State<AccountPage> {
  late Future<Json?> profile = load();
  Future<Json?> load() async {
    try {
      return await widget.api.call('/auth/me') as Json;
    } on ApiException catch (e) {
      if (e.status == 401) return null;
      rethrow;
    }
  }

  void refresh() => setState(() => profile = load());
  @override
  Widget build(BuildContext context) => FutureBuilder<Json?>(
    future: profile,
    builder: (context, s) {
      if (s.hasError) return Failure(readable(s.error!), refresh);
      if (s.connectionState != ConnectionState.done) {
        return const Center(
          child: CircularProgressIndicator(semanticsLabel: 'Memuat profil'),
        );
      }
      final user = s.data;
      if (user == null) {
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text('Akun Rancak Trip'),
            for (final entry in const {
              'login': 'Masuk',
              'register': 'Daftar',
              'request': 'Lupa kata sandi',
              'verify': 'Verifikasi email',
              'reset': 'Gunakan token reset',
            }.entries)
              OutlinedButton(
                onPressed: () async {
                  final signedIn = await Navigator.of(context).push<bool>(
                    MaterialPageRoute(
                      builder: (_) => AuthPage(
                        api: widget.api,
                        mode: entry.key,
                        title: entry.value,
                      ),
                    ),
                  );
                  if (signedIn == true && mounted) refresh();
                },
                child: Text(entry.value),
              ),
          ],
        );
      }
      return Profile(api: widget.api, user: user, reload: refresh);
    },
  );
}

class AuthPage extends StatefulWidget {
  const AuthPage({
    super.key,
    required this.api,
    required this.mode,
    required this.title,
  });
  final Api api;
  final String mode, title;
  @override
  State<AuthPage> createState() => _AuthPageState();
}

class _AuthPageState extends State<AuthPage> {
  bool adminLogin = false;
  final email = TextEditingController(),
      password = TextEditingController(),
      name = TextEditingController(),
      token = TextEditingController(),
      code = TextEditingController();
  @override
  void dispose() {
    for (final c in [email, password, name, token, code]) {
      c.dispose();
    }
    super.dispose();
  }

  TextField input(
    TextEditingController controller,
    String label, {
    bool secret = false,
    TextInputType? keyboard,
  }) => TextField(
    controller: controller,
    obscureText: secret,
    keyboardType: keyboard,
    decoration: InputDecoration(labelText: label),
    autocorrect: !secret,
  );
  @override
  Widget build(BuildContext context) {
    final mode = widget.mode;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ActionForm(
            label: widget.title,
            fields: [
              if (mode == 'register') input(name, 'Nama'),
              if (['login', 'register', 'request'].contains(mode))
                input(email, 'Email', keyboard: TextInputType.emailAddress),
              if (['login', 'register', 'reset'].contains(mode))
                input(
                  password,
                  'Kata sandi (minimal 12 karakter)',
                  secret: true,
                ),
              if (mode == 'login')
                CheckboxListTile(
                  title: const Text('Masuk sebagai Super Admin'),
                  value: adminLogin,
                  onChanged: (value) => setState(() {
                    adminLogin = value == true;
                    code.clear();
                  }),
                ),
              if (mode == 'login' && adminLogin)
                input(
                  code,
                  'Kode autentikator (Super Admin)',
                  keyboard: TextInputType.number,
                ),
              if (mode == 'reset' || mode == 'verify')
                input(token, 'Token dari tautan email'),
            ],
            submit: () async {
              final address = email.text.trim();
              final payload = {'email': address, 'password': password.text};
              switch (mode) {
                case 'login':
                  await widget.api.login({
                    ...payload,
                    'role': adminLogin ? 'admin' : 'tourist',
                    if (adminLogin) 'code': code.text.trim(),
                  });
                  if (context.mounted) Navigator.pop(context, true);
                  return 'Berhasil masuk.';
                case 'register':
                  await widget.api.call(
                    '/auth/register',
                    method: 'POST',
                    body: {...payload, 'name': name.text.trim()},
                  );
                  return 'Buka kotak masuk untuk verifikasi email.';
                case 'request':
                  await widget.api.call(
                    '/auth/reset/request',
                    method: 'POST',
                    body: {'email': address},
                  );
                  return 'Jika akun terdaftar, tautan akan dikirim.';
                case 'reset':
                  await widget.api.call(
                    '/auth/reset',
                    method: 'POST',
                    body: {
                      'token': token.text.trim(),
                      'password': password.text,
                    },
                  );
                  return 'Kata sandi diperbarui.';
                default:
                  await widget.api.call(
                    '/auth/verify',
                    method: 'POST',
                    body: {'token': token.text.trim()},
                  );
                  return 'Email terverifikasi.';
              }
            },
          ),
          if (mode == 'verify')
            Padding(
              padding: const EdgeInsets.only(top: 20),
              child: ActionForm(
                label: 'Kirim ulang tautan verifikasi',
                fields: [
                  input(email, 'Email', keyboard: TextInputType.emailAddress),
                ],
                submit: () async {
                  await widget.api.call(
                    '/auth/verify/resend',
                    method: 'POST',
                    body: {'email': email.text.trim()},
                  );
                  return 'Jika akun perlu verifikasi, tautan akan dikirim.';
                },
              ),
            ),
        ],
      ),
    );
  }
}

class Profile extends StatefulWidget {
  const Profile({
    super.key,
    required this.api,
    required this.user,
    required this.reload,
  });
  final Api api;
  final Json user;
  final VoidCallback reload;
  @override
  State<Profile> createState() => _ProfileState();
}

class _ProfileState extends State<Profile> {
  late final name = TextEditingController(text: widget.user['name'] as String);
  final code = TextEditingController();
  String? nextRole;
  @override
  void dispose() {
    name.dispose();
    code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.user;
    final roles = (user['roles'] as List).cast<String>();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          user['name'] as String,
          style: Theme.of(context).textTheme.headlineMedium,
        ),
        Text('${user['email']} · ${roleNames[user['role']]}'),
        const SizedBox(height: 16),
        ActionForm(
          label: 'Simpan profil',
          fields: [
            TextField(
              controller: name,
              decoration: const InputDecoration(labelText: 'Nama'),
            ),
          ],
          submit: () async {
            await widget.api.call(
              '/auth/me',
              method: 'PATCH',
              body: {'name': name.text.trim()},
            );
            widget.reload();
            return 'Profil diperbarui.';
          },
        ),
        if (roles.length > 1)
          ActionForm(
            label: 'Ganti peran',
            fields: [
              DropdownButtonFormField<String>(
                initialValue: nextRole ?? user['role'] as String,
                items: roles
                    .map(
                      (r) => DropdownMenuItem(
                        value: r,
                        child: Text(roleNames[r] ?? r),
                      ),
                    )
                    .toList(),
                onChanged: (r) => setState(() => nextRole = r),
              ),
              if (nextRole == 'admin' && user['role'] != 'admin')
                TextField(
                  controller: code,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Kode autentikator',
                  ),
                ),
            ],
            submit: () async {
              await widget.api.switchRole({
                'role': nextRole ?? user['role'],
                if (code.text.trim().isNotEmpty) 'code': code.text.trim(),
              });
              widget.reload();
              return 'Peran diperbarui.';
            },
          ),
        OutlinedButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => Notifications(api: widget.api)),
          ),
          child: const Text('Notifikasi'),
        ),
        OutlinedButton(
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(
              builder: (_) =>
                  Sessions(api: widget.api, onRevoke: widget.reload),
            ),
          ),
          child: const Text('Sesi aktif'),
        ),
        if (user['role'] != 'admin')
          OutlinedButton(
            onPressed: () => Navigator.of(
              context,
            ).push(MaterialPageRoute(builder: (_) => Onboard(api: widget.api))),
            child: const Text('Pengajuan mitra'),
          ),
        OutlinedButton(
          onPressed: () => openLink(context, Uri.parse('$webBase/dashboard')),
          child: const Text('Buka dashboard web · masuk di peramban'),
        ),
        ActionForm(
          label: 'Keluar',
          fields: const [],
          submit: () async {
            await widget.api.logout();
            widget.reload();
            return 'Sesi berakhir.';
          },
        ),
      ],
    );
  }
}

class Notifications extends StatefulWidget {
  const Notifications({super.key, required this.api});
  final Api api;
  @override
  State<Notifications> createState() => _NotificationsState();
}

class _NotificationsState extends State<Notifications> {
  int page = 1;
  late Future<Json> data = load();
  Future<Json> load() async =>
      await widget.api.call('/notifications', query: {'page': '$page'}) as Json;
  void reload([int change = 0]) => setState(() {
    page += change;
    data = load();
  });
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Notifikasi')),
    body: FutureBuilder<Json>(
      future: data,
      builder: (context, s) {
        if (s.hasError) return Failure(readable(s.error!), reload);
        if (!s.hasData) return const Center(child: CircularProgressIndicator());
        final rows = objects(s.data!['items']);
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text("${s.data!['unread']} belum dibaca"),
            if (rows.isEmpty) const Text('Belum ada notifikasi.'),
            ...rows.map(
              (r) => Card(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(r['message'] as String),
                      Text(wib(r['created_at'] as String)),
                      if (r['read_at'] == null)
                        ActionForm(
                          label: 'Tandai dibaca',
                          fields: const [],
                          submit: () async {
                            await widget.api.call(
                              "/notifications/${r['id']}",
                              method: 'PATCH',
                              body: {},
                            );
                            reload();
                            return 'Ditandai dibaca.';
                          },
                        ),
                    ],
                  ),
                ),
              ),
            ),
            Wrap(
              spacing: 8,
              children: [
                OutlinedButton(
                  onPressed: page > 1 ? () => reload(-1) : null,
                  child: const Text('Sebelumnya'),
                ),
                OutlinedButton(
                  onPressed: s.data!['hasNext'] == true
                      ? () => reload(1)
                      : null,
                  child: const Text('Berikutnya'),
                ),
              ],
            ),
          ],
        );
      },
    ),
  );
}

class Sessions extends StatefulWidget {
  const Sessions({super.key, required this.api, required this.onRevoke});
  final Api api;
  final VoidCallback onRevoke;
  @override
  State<Sessions> createState() => _SessionsState();
}

class _SessionsState extends State<Sessions> {
  late Future<dynamic> data = widget.api.call('/auth/sessions');
  void reload() => setState(() => data = widget.api.call('/auth/sessions'));
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Sesi aktif')),
    body: FutureBuilder<dynamic>(
      future: data,
      builder: (context, s) {
        if (s.hasError) return Failure(readable(s.error!), reload);
        if (!s.hasData) return const Center(child: CircularProgressIndicator());
        return ListView(
          padding: const EdgeInsets.all(16),
          children: objects(s.data)
              .map(
                (r) => Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      children: [
                        Text(
                          "${roleNames[r['role']]} · ${r['current'] == true ? 'Perangkat ini' : wib(r['created_at'] as String)}",
                        ),
                        ActionForm(
                          label: 'Cabut sesi',
                          fields: const [],
                          submit: () async {
                            await widget.api.call(
                              "/auth/sessions/${r['id']}",
                              method: 'DELETE',
                            );
                            if (r['current'] == true) {
                              await widget.api.clear();
                              if (context.mounted) Navigator.pop(context);
                              widget.onRevoke();
                            } else {
                              reload();
                            }
                            return 'Sesi dicabut.';
                          },
                        ),
                      ],
                    ),
                  ),
                ),
              )
              .toList(),
        );
      },
    ),
  );
}

class Onboard extends StatefulWidget {
  const Onboard({super.key, required this.api});
  final Api api;
  @override
  State<Onboard> createState() => _OnboardState();
}

class _OnboardState extends State<Onboard> {
  late Future<dynamic> data = widget.api.call('/partner/applications');
  final name = TextEditingController(),
      description = TextEditingController(),
      invitation = TextEditingController();
  String kind = 'pokdarwis';
  void reload() =>
      setState(() => data = widget.api.call('/partner/applications'));
  @override
  void dispose() {
    name.dispose();
    description.dispose();
    invitation.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Pengajuan mitra')),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        FutureBuilder<dynamic>(
          future: data,
          builder: (context, s) {
            if (s.hasError) return Failure(readable(s.error!), reload);
            if (!s.hasData) return const LinearProgressIndicator();
            final rows = objects(s.data);
            if (rows.isEmpty) return const Text('Belum ada pengajuan.');
            return Column(
              children: rows
                  .map(
                    (r) => ListTile(
                      title: Text(r['name'] as String),
                      subtitle: Text(r['status'] as String),
                      onTap: () => openLink(
                        context,
                        Uri.parse("$webBase/dashboard/pengajuan/${r['id']}"),
                      ),
                    ),
                  )
                  .toList(),
            );
          },
        ),
        const Text(
          'Lengkapi dokumen dan kirim pengajuan melalui dashboard web. Masuk dengan akun yang sama.',
        ),
        OutlinedButton(
          onPressed: () =>
              openLink(context, Uri.parse('$webBase/dashboard/pengajuan')),
          child: const Text('Buka pengajuan di web'),
        ),
        ActionForm(
          label: 'Buat draf pengajuan',
          fields: [
            TextField(
              controller: name,
              decoration: const InputDecoration(labelText: 'Nama mitra'),
            ),
            DropdownButtonFormField<String>(
              initialValue: kind,
              decoration: const InputDecoration(labelText: 'Jenis mitra'),
              items: ['pokdarwis', 'umkm', 'guide']
                  .map(
                    (v) =>
                        DropdownMenuItem(value: v, child: Text(roleNames[v]!)),
                  )
                  .toList(),
              onChanged: (v) => kind = v ?? 'pokdarwis',
            ),
            TextField(
              controller: description,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Deskripsi'),
            ),
          ],
          submit: () async {
            await widget.api.call(
              '/partner/applications',
              method: 'POST',
              body: {
                'name': name.text.trim(),
                'description': description.text.trim(),
                'kind': kind,
              },
            );
            reload();
            return 'Draf tersedia di dashboard web.';
          },
        ),
        const Divider(),
        ActionForm(
          label: 'Terima undangan',
          fields: [
            TextField(
              controller: invitation,
              decoration: const InputDecoration(labelText: 'Token undangan'),
            ),
          ],
          submit: () async {
            await widget.api.call(
              '/partner/invitations/accept',
              method: 'POST',
              body: {'token': invitation.text.trim()},
            );
            reload();
            return 'Undangan diterima.';
          },
        ),
      ],
    ),
  );
}
