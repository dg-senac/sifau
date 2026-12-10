import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import { Loader2, MapPin } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Occurrence } from '@/lib/types';
import { OCCURRENCE_COLUMNS } from '@/lib/columns';
import { EmptyState, PageTitle } from '@/components/ui';

const STATUS_COLOR: Record<string, string> = {
  Aberta: '#4f8fe1',
  Triada: '#4f8fe1',
  Atribuída: '#f0a428',
  'Em vistoria': '#f0a428',
  Resolvida: '#2aaf75',
  Arquivada: '#9aa8b8',
  Escalonada: '#be4d4d',
};

export function MapScreen() {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletMap = useRef<L.Map | null>(null);
  const clusterGroup = useRef<any>(null);
  const [items, setItems] = useState<Occurrence[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchOccurrences = async () => {
      // O mapa precisa só de posição e rótulo do pino. Pedir `*` aqui chegava a
      // baixar centenas de megabytes de fotos em base64 para desenhar pontos.
      const { data } = await supabase
        .from('ocorrencias')
        .select(OCCURRENCE_COLUMNS)
        .not('latitude', 'is', null)
        .not('longitude', 'is', null)
        .order('created_at', { ascending: false })
        .limit(150);

      setItems(data ?? []);
      setLoading(false);
    };

    fetchOccurrences();
  }, []);

  useEffect(() => {
    if (!mapRef.current || leafletMap.current) return;
    leafletMap.current = L.map(mapRef.current, { zoomControl: true }).setView([-8.0476, -34.877], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 19,
    }).addTo(leafletMap.current);

    // Agrupa pontos próximos em um único círculo com o número de ocorrências.
    // Em telas pequenas (celular) isso evita que dezenas de pinos se sobreponham
    // e fiquem ilegíveis; ao zoomar, o grupo se desfaz nos marcadores individuais.
    clusterGroup.current = (L as any).markerClusterGroup({
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      spiderfyOnMaxZoom: true,
      removeOutsideVisibleBounds: true,
    });
    leafletMap.current.addLayer(clusterGroup.current);

    return () => {
      if (clusterGroup.current) {
        leafletMap.current?.removeLayer(clusterGroup.current);
        clusterGroup.current = null;
      }
      leafletMap.current?.remove();
      leafletMap.current = null;
    };
  }, []);

  useEffect(() => {
    const map = leafletMap.current;
    const group = clusterGroup.current;
    if (!map || !group || !items.length) return;
    group.clearLayers();
    const markers: L.Marker[] = [];
    items.forEach((item) => {
      if (item.latitude == null || item.longitude == null) return;
      const popup = document.createElement('div');
      const category = document.createElement('strong');
      const neighborhood = document.createElement('span');
      const status = document.createElement('span');
      category.textContent = item.categoria;
      neighborhood.textContent = item.bairro;
      status.textContent = item.status;
      status.style.color = '#8090a3';
      popup.append(category, document.createElement('br'), neighborhood, document.createElement('br'), status);
      const marker = L.marker([item.latitude, item.longitude], {
        title: item.categoria,
        alt: item.categoria,
      })
        .bindPopup(popup)
        .bindTooltip(item.categoria, { direction: 'top', offset: [0, -10] });
      marker.addTo(group);
      markers.push(marker);
    });
    if (markers.length) {
      map.fitBounds(group.getBounds().pad(0.2));
    }
    return () => { group.clearLayers(); };
  }, [items]);

  return (
    <>
      <PageTitle
        eyebrow="Visão geográfica"
        title="Mapa da cidade"
        action={loading ? <Loader2 className="spin" size={18} /> : <span className="result-count">{items.length} pontos</span>}
      />
      <div className="leaflet-container-wrap">
        <div ref={mapRef} className="leaflet-map" />
      </div>
      <div className="map-legend">
        <span><i style={{ background: '#4f8fe1' }} /> Aberta / triada</span>
        <span><i style={{ background: '#f0a428' }} /> Em andamento</span>
        <span><i style={{ background: '#2aaf75' }} /> Resolvida</span>
        <span><i style={{ background: '#be4d4d' }} /> Escalonada</span>
      </div>
      {!loading && items.length === 0 && (
        <EmptyState icon={<MapPin size={27} />} title="Sem ocorrências geolocalizadas" message="Registros com localização aparecerão aqui." />
      )}
    </>
  );
}
