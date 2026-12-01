import 'package:flutter/material.dart';

import 'account.dart';
import 'api.dart';
import 'catalog.dart';

const forest = Color(0xff174c3c);
const cream = Color(0xfff8f4eb);
const ink = Color(0xff172b24);

void main() => runApp(RancakApp(api: Api()));

class RancakApp extends StatelessWidget {
  const RancakApp({super.key, required this.api});
  final Api api;
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Rancak Trip',
    theme: ThemeData(
      useMaterial3: true,
      colorScheme: ColorScheme.fromSeed(
        seedColor: forest,
        surface: cream,
        onSurface: ink,
      ),
      scaffoldBackgroundColor: cream,
      inputDecorationTheme: const InputDecorationTheme(
        border: OutlineInputBorder(),
      ),
      cardTheme: const CardThemeData(
        clipBehavior: Clip.antiAlias,
        margin: EdgeInsets.symmetric(vertical: 8),
      ),
    ),
    home: Shell(api: api),
  );
}

class Shell extends StatefulWidget {
  const Shell({super.key, required this.api});
  final Api api;
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int tab = 0;
  final visited = <int>{0};
  String keyword = '';
  String? category;
  late Future<void> ready = widget.api.init();
  void explore(String q, [String? c]) => setState(() {
    keyword = q;
    category = c;
    visited.add(1);
    tab = 1;
  });
  @override
  Widget build(BuildContext context) => FutureBuilder<void>(
    future: ready,
    builder: (context, snapshot) {
      if (snapshot.hasError) {
        return Scaffold(
          body: Center(
            child: Failure(
              'Penyimpanan sesi belum dapat dibuka.',
              () => setState(() => ready = widget.api.init()),
            ),
          ),
        );
      }
      if (snapshot.connectionState != ConnectionState.done) {
        return const Scaffold(
          body: Center(
            child: CircularProgressIndicator(
              semanticsLabel: 'Memuat Rancak Trip',
            ),
          ),
        );
      }
      return Scaffold(
        appBar: AppBar(
          title: const Text('Rancak Trip'),
          actions: [
            IconButton(
              tooltip: 'Bantuan',
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => FaqPage(api: widget.api)),
              ),
              icon: const Icon(Icons.help_outline),
            ),
          ],
        ),
        body: SafeArea(
          child: IndexedStack(
            index: tab,
            children: [
              HomePage(api: widget.api, onExplore: explore),
              if (visited.contains(1))
                ExplorePage(
                  key: ValueKey((keyword, category)),
                  api: widget.api,
                  initial: keyword,
                  initialCategory: category,
                )
              else
                const SizedBox.shrink(),
              if (tab == 2)
                FavoritesPage(api: widget.api)
              else
                const SizedBox.shrink(),
              if (visited.contains(3))
                AccountPage(api: widget.api)
              else
                const SizedBox.shrink(),
            ],
          ),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: tab,
          onDestinationSelected: (value) => setState(() {
            visited.add(value);
            tab = value;
          }),
          destinations: const [
            NavigationDestination(
              icon: Icon(Icons.home_outlined),
              label: 'Beranda',
            ),
            NavigationDestination(
              icon: Icon(Icons.travel_explore),
              label: 'Eksplorasi',
            ),
            NavigationDestination(
              icon: Icon(Icons.favorite_outline),
              label: 'Favorit',
            ),
            NavigationDestination(
              icon: Icon(Icons.person_outline),
              label: 'Profil',
            ),
          ],
        ),
      );
    },
  );
}

class Failure extends StatelessWidget {
  const Failure(this.message, this.retry, {super.key});
  final String message;
  final VoidCallback retry;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(16),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(message),
        TextButton(onPressed: retry, child: const Text('Coba lagi')),
      ],
    ),
  );
}

String readable(Object error) =>
    error is ApiException ? error.message : 'Layanan belum dapat diakses.';
