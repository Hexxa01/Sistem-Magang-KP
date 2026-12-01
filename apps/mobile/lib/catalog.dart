import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:intl/intl.dart';
import 'package:maplibre_gl/maplibre_gl.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:video_player/video_player.dart';
import 'package:http/http.dart' as http;

import 'api.dart';
import 'main.dart';

const labels = {
  'open': 'Buka',
  'closed': 'Tutup sementara',
  'maintenance': 'Dalam perawatan',
};
String money(dynamic value) => value == null
    ? 'Tarif belum tersedia'
    : NumberFormat.currency(
        locale: 'id_ID',
        symbol: 'Rp ',
        decimalDigits: 0,
      ).format(value);
String wib(String value) {
  final date = DateTime.parse(value).toUtc().add(const Duration(hours: 7));
  return '${DateFormat('dd/MM/yyyy HH:mm').format(date)} WIB';
}

Future<void> openLink(BuildContext context, Uri uri) async {
  final ok = await launchUrl(
    uri,
    mode: LaunchMode.externalApplication,
  ).catchError((Object _) => false);
  if (!ok && context.mounted) {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Tidak dapat membuka tautan.')),
    );
  }
}

class Picture extends StatelessWidget {
  const Picture({
    super.key,
    this.url,
    this.alt = 'Ilustrasi lanskap Minangkabau',
  });
  final String? url;
  final String alt;
  @override
  Widget build(BuildContext context) {
    final placeholder = Stack(
      fit: StackFit.expand,
      children: [
        Image.asset(
          'assets/minangkabau.webp',
          fit: BoxFit.cover,
          semanticLabel: 'Ilustrasi lanskap Minangkabau',
        ),
        const Positioned(
          left: 10,
          bottom: 10,
          child: Text(
            ' Ilustrasi ',
            style: TextStyle(color: Colors.white, backgroundColor: forest),
          ),
        ),
      ],
    );
    return AspectRatio(
      aspectRatio: 16 / 9,
      child: url == null
          ? placeholder
          : Image.network(
              url!,
              fit: BoxFit.cover,
              semanticLabel: alt,
              errorBuilder: (_, error, stack) => placeholder,
            ),
    );
  }
}

class PlaceCard extends StatelessWidget {
  const PlaceCard({
    super.key,
    required this.api,
    required this.place,
    this.selected = false,
  });
  final Api api;
  final Json place;
  final bool selected;
  @override
  Widget build(BuildContext context) {
    final media = place['cover'] as Json?;
    return Card(
      color: selected ? const Color(0xffe0eee3) : null,
      child: InkWell(
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => PlacePage(api: api, id: place['id'] as String),
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Picture(
              url: media == null
                  ? null
                  : '$apiBase/public/media/${media['id']}/thumbnail',
              alt: media?['alt'] as String? ?? 'Sampul destinasi',
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${place['category']} · ${place['region']}'),
                  Text(
                    place['name'] as String,
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  Text(
                    place['demo'] == true
                        ? 'DEMO · informasi contoh'
                        : labels[place['operational_status']] ?? '',
                  ),
                  if (place['recommendation_reason'] is String)
                    Text(place['recommendation_reason'] as String),
                  Text(money(place['price'])),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.api, required this.onExplore});
  final Api api;
  final void Function(String, [String?]) onExplore;
  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  late Future<List<dynamic>> data = load();
  Future<List<dynamic>> load() => Future.wait([
    widget.api.call('/public/recommendations', query: {'limit': '6'}),
    widget.api.call('/public/master/categories'),
    widget.api.call('/public/master/banners'),
  ]);
  final search = TextEditingController();
  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.all(16),
    children: [
      const Picture(),
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Text(
          'Jelajahi Rancaknyo Sumatera Barat.',
          style: Theme.of(context).textTheme.headlineMedium,
        ),
      ),
      TextField(
        controller: search,
        decoration: const InputDecoration(
          labelText: 'Cari destinasi',
          prefixIcon: Icon(Icons.search),
        ),
        onSubmitted: widget.onExplore,
      ),
      FilledButton(
        onPressed: () => widget.onExplore(search.text),
        child: const Text('Cari destinasi'),
      ),
      FutureBuilder<List<dynamic>>(
        future: data,
        builder: (context, s) {
          if (s.hasError) {
            return Failure(
              readable(s.error!),
              () => setState(() => data = load()),
            );
          }
          if (!s.hasData) {
            return const LinearProgressIndicator(
              semanticsLabel: 'Memuat destinasi',
            );
          }
          final results = s.data!,
              places = objects(results[0]['items']),
              categories = objects(results[1]),
              banners = objects(results[2]);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 16),
              Text(
                'Pilih pengalaman',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              Wrap(
                spacing: 8,
                children: categories
                    .map(
                      (c) => ActionChip(
                        label: Text(c['name'] as String),
                        onPressed: () =>
                            widget.onExplore('', c['id'] as String),
                      ),
                    )
                    .toList(),
              ),
              const SizedBox(height: 16),
              Text(
                'Destinasi pilihan',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              if (places.isEmpty) const Text('Belum ada destinasi terbit.'),
              ...places.map((p) => PlaceCard(api: widget.api, place: p)),
              ...banners.map(
                (b) => Card(
                  child: ListTile(
                    title: Text(b['title'] as String),
                    subtitle: Text(b['body'] as String),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    ],
  );
}

class ExplorePage extends StatefulWidget {
  const ExplorePage({
    super.key,
    required this.api,
    required this.initial,
    this.initialCategory,
  });
  final Api api;
  final String initial;
  final String? initialCategory;
  @override
  State<ExplorePage> createState() => _ExplorePageState();
}

class _ExplorePageState extends State<ExplorePage> {
  late final search = TextEditingController(text: widget.initial);
  final price = TextEditingController();
  final scroll = ScrollController();
  final keys = <String, GlobalKey>{};
  final fields = <String, String>{};
  late Future<List<dynamic>> masters = loadMasters();
  Future<List<dynamic>> loadMasters() => Future.wait(
    [
      'regions',
      'categories',
      'facilities',
    ].map((r) => widget.api.call('/public/master/$r')),
  );
  late Future<Json> data;
  Map<String, String> applied = {};
  int page = 1;
  bool map = false;
  String? selected;
  @override
  void initState() {
    super.initState();
    if (widget.initialCategory != null) {
      fields['category'] = widget.initialCategory!;
    }
    apply();
  }

  Future<Json> load() async =>
      await widget.api.call(
            '/public/destinations',
            query: {...applied, 'page': '$page', 'limit': '10'},
          )
          as Json;
  void apply() {
    final max = price.text.trim();
    if (max.isNotEmpty && (int.tryParse(max) == null || int.parse(max) < 0)) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Tarif maksimum harus berupa bilangan nonnegatif.'),
        ),
      );
      return;
    }
    setState(() {
      page = 1;
      selected = null;
      applied = {
        ...fields,
        if (search.text.trim().isNotEmpty) 'q': search.text.trim(),
        if (max.isNotEmpty) 'maxPrice': max,
      };
      data = load();
    });
  }

  @override
  void dispose() {
    search.dispose();
    price.dispose();
    scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListView(
    controller: scroll,
    padding: const EdgeInsets.all(16),
    children: [
      Text(
        'Eksplorasi destinasi',
        style: Theme.of(context).textTheme.headlineMedium,
      ),
      const SizedBox(height: 12),
      TextField(
        controller: search,
        decoration: const InputDecoration(labelText: 'Cari destinasi'),
        onSubmitted: (_) => apply(),
      ),
      ExpansionTile(
        title: const Text('Filter dan urutan'),
        children: [
          FutureBuilder<List<dynamic>>(
            future: masters,
            builder: (context, s) {
              if (s.hasError) {
                return Failure(
                  'Pilihan filter belum dapat dimuat. Pencarian tetap tersedia.',
                  () => setState(() => masters = loadMasters()),
                );
              }
              if (!s.hasData) return const LinearProgressIndicator();
              return Column(
                children: List.generate(3, (i) {
                  final key = ['region', 'category', 'facility'][i];
                  return DropdownButtonFormField<String>(
                    initialValue: fields[key] ?? '',
                    decoration: InputDecoration(
                      labelText: ['Daerah', 'Kategori', 'Fasilitas'][i],
                    ),
                    items: [
                      const DropdownMenuItem(value: '', child: Text('Semua')),
                      ...objects(s.data![i]).map(
                        (r) => DropdownMenuItem(
                          value: r['id'] as String,
                          child: Text(r['name'] as String),
                        ),
                      ),
                    ],
                    isExpanded: true,
                    onChanged: (v) {
                      if (v == null || v.isEmpty) {
                        fields.remove(key);
                      } else {
                        fields[key] = v;
                      }
                    },
                  );
                }),
              );
            },
          ),
          TextField(
            controller: price,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(labelText: 'Tarif maksimum (Rp)'),
          ),
          DropdownButtonFormField<String>(
            initialValue: 'name',
            decoration: const InputDecoration(labelText: 'Urutan'),
            items: const [
              DropdownMenuItem(value: 'name', child: Text('Nama')),
              DropdownMenuItem(value: 'price', child: Text('Tarif termurah')),
              DropdownMenuItem(value: 'recent', child: Text('Terbaru')),
            ],
            onChanged: (v) => fields['sort'] = v ?? 'name',
          ),
        ],
      ),
      Wrap(
        spacing: 8,
        children: [
          FilledButton(onPressed: apply, child: const Text('Terapkan filter')),
          OutlinedButton(
            onPressed: () => setState(() => map = !map),
            child: Text(map ? 'Sembunyikan peta' : 'Tampilkan peta'),
          ),
        ],
      ),
      FutureBuilder<Json>(
        future: data,
        builder: (context, s) {
          if (s.connectionState != ConnectionState.done) {
            return const LinearProgressIndicator(
              semanticsLabel: 'Memuat hasil',
            );
          }
          if (s.hasError) {
            return Failure(
              readable(s.error!),
              () => setState(() => data = load()),
            );
          }
          final rows = objects(s.data!['items']);
          return Column(
            children: [
              if (map)
                NativeMap(
                  key: ValueKey((page, applied)),
                  places: rows,
                  selected: selected,
                  onSelect: (id) {
                    setState(() => selected = id);
                    final target = keys[id]?.currentContext;
                    if (target != null) Scrollable.ensureVisible(target);
                  },
                ),
              if (rows.isEmpty)
                const Text('Tidak ada destinasi untuk filter ini.'),
              ...rows.map(
                (p) => Column(
                  key: keys.putIfAbsent(p['id'] as String, GlobalKey.new),
                  children: [
                    PlaceCard(
                      api: widget.api,
                      place: p,
                      selected: selected == p['id'],
                    ),
                    if (map && p['latitude'] != null && p['longitude'] != null)
                      TextButton(
                        onPressed: () {
                          setState(() => selected = p['id'] as String);
                          scroll.jumpTo(0);
                        },
                        child: Text("Sorot pin ${p['name']}"),
                      ),
                  ],
                ),
              ),
              Wrap(
                spacing: 8,
                children: [
                  OutlinedButton(
                    onPressed: page <= 1
                        ? null
                        : () => setState(() {
                            page--;
                            selected = null;
                            data = load();
                            scroll.jumpTo(0);
                          }),
                    child: const Text('Sebelumnya'),
                  ),
                  OutlinedButton(
                    onPressed: s.data!['hasNext'] != true
                        ? null
                        : () => setState(() {
                            page++;
                            selected = null;
                            data = load();
                            scroll.jumpTo(0);
                          }),
                    child: const Text('Berikutnya'),
                  ),
                ],
              ),
            ],
          );
        },
      ),
    ],
  );
}

class NativeMap extends StatefulWidget {
  const NativeMap({
    super.key,
    required this.places,
    this.onSelect,
    this.selected,
  });
  final List<Json> places;
  final ValueChanged<String>? onSelect;
  final String? selected;
  @override
  State<NativeMap> createState() => _NativeMapState();
}

class _NativeMapState extends State<NativeMap> {
  static const styleSetting = String.fromEnvironment(
    'MAP_STYLE_URL',
    defaultValue: 'bundled',
  );
  late final Future<String> styleData = styleSetting == 'bundled'
      ? rootBundle.loadString('assets/sumbar-style.json')
      : Future.value(styleSetting);
  MapLibreMapController? controller;
  String message = '';
  final circles = <String, String>{};
  List<Json> get pins => widget.places
      .where((p) => p['latitude'] != null && p['longitude'] != null)
      .toList();
  LatLng position(Json p) => LatLng(
    (p['latitude'] as num).toDouble(),
    (p['longitude'] as num).toDouble(),
  );
  Future<void> pinsReady() async {
    final map = controller;
    if (map == null) return;
    try {
      for (final pin in pins) {
        final circle = await map.addCircle(
          CircleOptions(
            geometry: position(pin),
            circleColor: '#174C3C',
            circleStrokeColor: '#FFFFFF',
            circleStrokeWidth: 2,
            circleRadius: 12,
          ),
        );
        circles[circle.id] = pin['id'] as String;
      }
    } catch (_) {
      if (mounted) setState(() => message = 'Pin belum dapat dimuat.');
    }
  }

  @override
  void didUpdateWidget(covariant NativeMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.selected == null || widget.selected == oldWidget.selected) {
      return;
    }
    final matching = pins.where((p) => p['id'] == widget.selected);
    if (matching.isNotEmpty) {
      controller?.moveCamera(
        CameraUpdate.newLatLngZoom(position(matching.first), 11),
      );
    }
  }

  Future<void> locate() async {
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        throw StateError('denied');
      }
      final p = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          timeLimit: Duration(seconds: 10),
        ),
      );
      await controller?.animateCamera(
        CameraUpdate.newLatLngZoom(LatLng(p.latitude, p.longitude), 11),
      );
      if (mounted) {
        setState(() => message = 'Peta dipusatkan pada lokasi perangkat.');
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => message =
              'Lokasi tidak dapat diakses. Daftar dan pin tetap tersedia.',
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (styleSetting.isEmpty) {
      return const Card(
        child: ListTile(
          title: Text('Peta belum tersedia'),
          subtitle: Text(
            'Gunakan daftar destinasi atau tautan Google Maps yang tersedia.',
          ),
        ),
      );
    }
    if (pins.isEmpty) {
      return const Card(
        child: ListTile(title: Text('Belum ada destinasi dengan koordinat')),
      );
    }
    return FutureBuilder<String>(
      future: styleData,
      builder: (context, snapshot) {
        if (snapshot.hasError) return const Text('Peta belum tersedia.');
        if (!snapshot.hasData) {
          return const LinearProgressIndicator(semanticsLabel: 'Memuat peta');
        }
        return Column(
          children: [
            SizedBox(
              height: 280,
              child: MapLibreMap(
                styleString: snapshot.data!,
                initialCameraPosition: CameraPosition(
                  target: pins.length == 1
                      ? position(pins.first)
                      : const LatLng(-0.7, 100.4),
                  zoom: pins.length == 1 ? 12 : 7,
                ),
                onMapCreated: (map) {
                  controller = map;
                  map.onCircleTapped.add((circle) {
                    final id = circles[circle.id];
                    if (id != null) widget.onSelect?.call(id);
                  });
                },
                onStyleLoadedCallback: pinsReady,
              ),
            ),
            OutlinedButton(
              onPressed: locate,
              child: const Text('Pusatkan lokasi'),
            ),
            if (message.isNotEmpty) Text(message),
            if (styleSetting == 'bundled')
              const Text(
                'Peta dasar Natural Earth · gunakan Google Maps untuk rute.',
              ),
          ],
        );
      },
    );
  }
}

class PlacePage extends StatefulWidget {
  const PlacePage({super.key, required this.api, required this.id});
  final Api api;
  final String id;
  @override
  State<PlacePage> createState() => _PlacePageState();
}

class _PlacePageState extends State<PlacePage> {
  late Future<Json> data = load();
  String get path => '/public/destinations/${widget.id}';
  Future<Json> load() async {
    final result = await widget.api.call(path) as Json;
    await event('view');
    return result;
  }

  Future<void> event(String kind) async {
    try {
      await widget.api.call(
        '$path/events',
        method: 'POST',
        body: {'kind': kind},
        renew: false,
      );
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Detail destinasi')),
    body: FutureBuilder<Json>(
      future: data,
      builder: (context, s) {
        if (s.hasError) {
          return Failure(
            readable(s.error!),
            () => setState(() => data = load()),
          );
        }
        if (!s.hasData) {
          return const Center(
            child: CircularProgressIndicator(semanticsLabel: 'Memuat detail'),
          );
        }
        final d = s.data!,
            media = objects(d['media']),
            hours = objects(d['hours']),
            demo = d['demo'] == true;
        final phone = d['phone'] as String?,
            wa = d['whatsapp'] as String?,
            maps = d['maps_url'] as String?;
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text('${d['category']} · ${d['region']}'),
            Text(
              d['name'] as String,
              style: Theme.of(context).textTheme.headlineMedium,
            ),
            if (demo) const Text('DEMO · Informasi belum diverifikasi.'),
            if (media.isEmpty) const Picture(),
            ...media.map((m) {
              final base = '$apiBase/public/media/${m['id']}';
              return m['mime'] == 'video/mp4'
                  ? MediaVideo(
                      base: base,
                      alt: m['alt'] as String,
                      captions: m['has_captions'] == true,
                    )
                  : Picture(url: '$base/file', alt: m['alt'] as String);
            }),
            const SizedBox(height: 16),
            if (!demo) ...[
              Text(labels[d['operational_status']] ?? ''),
              Text('Diperbarui ${wib(d['status_updated_at'] as String)}'),
              if (d['operational_reason'] != null)
                Text(d['operational_reason'] as String),
              if (d['expected_open_at'] != null)
                Text('Perkiraan buka ${wib(d['expected_open_at'] as String)}'),
            ],
            Text(d['description'] as String),
            const Divider(),
            const Text(
              'Fasilitas',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            Text(
              (d['facilities'] as List).isEmpty
                  ? 'Informasi fasilitas belum tersedia.'
                  : (d['facilities'] as List).join(' · '),
            ),
            const Text(
              'Jam terjadwal',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
            if (hours.isEmpty) const Text('Jadwal belum tersedia.'),
            ...hours.map(
              (h) => Text(
                "${['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'][(h['day'] as int) - 1]} · ${(h['opens'] as String).substring(0, 5)}–${(h['closes'] as String).substring(0, 5)} WIB",
              ),
            ),
            Text(money(d['price'])),
            const Text(
              'Tarif, status dan kontak bersifat informatif. Konfirmasi langsung kepada pengelola.',
            ),
            if (phone != null)
              OutlinedButton(
                onPressed: () {
                  event('phone');
                  openLink(context, Uri(scheme: 'tel', path: phone));
                },
                child: const Text('Telepon pengelola'),
              ),
            if (wa != null)
              OutlinedButton(
                onPressed: () {
                  event('whatsapp');
                  openLink(context, Uri.https('wa.me', '/${wa.substring(1)}'));
                },
                child: const Text('WhatsApp pengelola'),
              ),
            const Divider(),
            Text(d['address'] as String),
            if (d['latitude'] != null)
              NativeMap(places: [d])
            else
              const Text('Koordinat belum tersedia.'),
            if (maps != null)
              OutlinedButton(
                onPressed: () => openLink(context, Uri.parse(maps)),
                child: const Text('Buka Google Maps'),
              ),
            OutlinedButton.icon(
              icon: const Icon(Icons.favorite_outline),
              label: const Text('Simpan ke Favorit'),
              onPressed: () async {
                String message;
                try {
                  await widget.api.call(
                    '/favorites/${widget.id}',
                    method: 'POST',
                  );
                  message = 'Destinasi tersimpan di Favorit.';
                } catch (error) {
                  message = readable(error);
                }
                if (context.mounted) {
                  ScaffoldMessenger.of(
                    context,
                  ).showSnackBar(SnackBar(content: Text(message)));
                }
              },
            ),
            ReportForm(api: widget.api, path: '$path/reports'),
          ],
        );
      },
    ),
  );
}

class MediaVideo extends StatefulWidget {
  const MediaVideo({
    super.key,
    required this.base,
    required this.alt,
    required this.captions,
  });
  final String base, alt;
  final bool captions;
  @override
  State<MediaVideo> createState() => _MediaVideoState();
}

class _MediaVideoState extends State<MediaVideo> {
  late final controller = VideoPlayerController.networkUrl(
    Uri.parse('${widget.base}/file'),
    closedCaptionFile: widget.captions ? loadCaptions() : null,
  );
  late Future<void> ready = controller.initialize();
  Future<ClosedCaptionFile> loadCaptions() async {
    final response = await http.get(Uri.parse('${widget.base}/captions'));
    return WebVTTCaptionFile(response.body);
  }

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<void>(
    future: ready,
    builder: (context, s) {
      if (s.hasError) {
        return Failure(
          'Video belum dapat dimuat.',
          () => setState(() => ready = controller.initialize()),
        );
      }
      if (s.connectionState != ConnectionState.done) {
        return Picture(url: '${widget.base}/thumbnail', alt: widget.alt);
      }
      return ValueListenableBuilder<VideoPlayerValue>(
        valueListenable: controller,
        builder: (context, value, _) => Column(
          children: [
            AspectRatio(
              aspectRatio: value.aspectRatio,
              child: Stack(
                alignment: Alignment.bottomCenter,
                children: [
                  Semantics(label: widget.alt, child: VideoPlayer(controller)),
                  ClosedCaption(text: value.caption.text),
                ],
              ),
            ),
            IconButton(
              tooltip: value.isPlaying ? 'Jeda' : 'Putar',
              onPressed: () =>
                  value.isPlaying ? controller.pause() : controller.play(),
              icon: Icon(value.isPlaying ? Icons.pause : Icons.play_arrow),
            ),
          ],
        ),
      );
    },
  );
}

class ReportForm extends StatefulWidget {
  const ReportForm({super.key, required this.api, required this.path});
  final Api api;
  final String path;
  @override
  State<ReportForm> createState() => _ReportFormState();
}

class _ReportFormState extends State<ReportForm> {
  final text = TextEditingController();
  String status = '';
  bool busy = false;
  @override
  void dispose() {
    text.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ExpansionTile(
    title: const Text('Laporkan kesalahan informasi'),
    children: [
      TextField(
        controller: text,
        maxLength: 1500,
        maxLines: 3,
        decoration: const InputDecoration(
          labelText: 'Kesalahan yang ditemukan',
        ),
      ),
      FilledButton(
        onPressed: busy
            ? null
            : () async {
                setState(() => busy = true);
                try {
                  await widget.api.call(
                    widget.path,
                    method: 'POST',
                    body: {'message': text.text},
                  );
                  if (mounted) {
                    text.clear();
                    setState(() => status = 'Laporan berhasil dikirim.');
                  }
                } catch (e) {
                  if (mounted) setState(() => status = readable(e));
                } finally {
                  if (mounted) setState(() => busy = false);
                }
              },
        child: const Text('Kirim laporan'),
      ),
      if (status.isNotEmpty) Semantics(liveRegion: true, child: Text(status)),
    ],
  );
}

class FaqPage extends StatefulWidget {
  const FaqPage({super.key, required this.api});
  final Api api;
  @override
  State<FaqPage> createState() => _FaqPageState();
}

class _FaqPageState extends State<FaqPage> {
  late Future<dynamic> entries = widget.api.call('/public/master/faq');
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Bantuan')),
    body: FutureBuilder<dynamic>(
      future: entries,
      builder: (context, s) {
        if (s.hasError) {
          return Failure(
            readable(s.error!),
            () =>
                setState(() => entries = widget.api.call('/public/master/faq')),
          );
        }
        if (!s.hasData) return const Center(child: CircularProgressIndicator());
        final rows = objects(s.data);
        return rows.isEmpty
            ? const Center(child: Text('Belum ada pertanyaan umum.'))
            : ListView(
                children: rows
                    .map(
                      (r) => ExpansionTile(
                        title: Text(r['question'] as String),
                        children: [
                          Padding(
                            padding: const EdgeInsets.all(16),
                            child: Text(r['answer'] as String),
                          ),
                        ],
                      ),
                    )
                    .toList(),
              );
      },
    ),
  );
}

class FavoritesPage extends StatefulWidget {
  const FavoritesPage({super.key, required this.api});
  final Api api;
  @override
  State<FavoritesPage> createState() => _FavoritesPageState();
}

class _FavoritesPageState extends State<FavoritesPage> {
  int page = 1;
  late Future<dynamic> entries = load();
  Future<dynamic> load() =>
      widget.api.call('/favorites', query: {'page': page.toString()});
  void refresh(int next) => setState(() {
    page = next;
    entries = load();
  });

  Future<void> remove(Json item) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Hapus ${item['name']} dari favorit?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Batal'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Hapus'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await widget.api.call('/favorites/${item['id']}', method: 'DELETE');
      if (mounted) refresh(page);
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text(readable(error))));
      }
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<dynamic>(
    future: entries,
    builder: (context, snapshot) {
      if (snapshot.connectionState != ConnectionState.done) {
        return const Center(child: CircularProgressIndicator());
      }
      if (snapshot.hasError) {
        return Failure(readable(snapshot.error!), () => refresh(page));
      }
      final data = snapshot.data as Json;
      final items = (data['items'] as List).cast<Json>();
      return ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Favorit saya',
            style: Theme.of(context).textTheme.headlineMedium,
          ),
          if (items.isEmpty)
            const Text('Belum ada destinasi tersimpan pada halaman ini.'),
          for (final item in items) ...[
            PlaceCard(api: widget.api, place: item),
            TextButton(
              onPressed: () => remove(item),
              child: const Text('Hapus dari favorit'),
            ),
          ],
          if (page > 1)
            TextButton(
              onPressed: () => refresh(page - 1),
              child: const Text('Sebelumnya'),
            ),
          if (data['hasNext'] == true)
            TextButton(
              onPressed: () => refresh(page + 1),
              child: const Text('Berikutnya'),
            ),
        ],
      );
    },
  );
}
