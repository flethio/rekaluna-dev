import { useMemo, useState } from 'react';
import { useEditor } from '../editor/Editor';
import { addLibraryItem, dragProps, type LibraryItem } from './library';
import { Search } from './controls';

type LocalPhoto = { id: string; name: string; width: number; height: number };

// Shipped with the editor. These paths are same-origin static assets; placing
// one copies its bytes into the design's local asset store.
const LOCAL_PHOTOS: LocalPhoto[] = [
  { id: 'archipelago', name: 'Archipelago', width: 1536, height: 1024 },
  { id: 'bread', name: 'Fresh bread', width: 1024, height: 1536 },
  { id: 'city-tram', name: 'City tram', width: 1066, height: 1600 },
  { id: 'city', name: 'City', width: 1024, height: 1536 },
  { id: 'coffee-pour', name: 'Pouring coffee', width: 1066, height: 1600 },
  { id: 'coffee', name: 'Coffee', width: 1024, height: 1536 },
  { id: 'concert', name: 'Concert', width: 1536, height: 1024 },
  { id: 'crowd-gig', name: 'Concert crowd', width: 1600, height: 1066 },
  { id: 'desk', name: 'Desk', width: 1536, height: 1024 },
  { id: 'dinner-table', name: 'Dinner table', width: 1600, height: 1066 },
  { id: 'dog', name: 'Dog', width: 1024, height: 1024 },
  { id: 'flowers-studio', name: 'Flowers in studio', width: 1066, height: 1600 },
  { id: 'flowers', name: 'Flowers', width: 1024, height: 1024 },
  { id: 'food', name: 'Food', width: 1536, height: 1024 },
  { id: 'forest', name: 'Forest', width: 1024, height: 1536 },
  { id: 'friends', name: 'Friends', width: 1536, height: 1024 },
  { id: 'hands-clay', name: 'Hands shaping clay', width: 1600, height: 1066 },
  { id: 'man', name: 'Portrait', width: 1024, height: 1536 },
  { id: 'market-produce', name: 'Market produce', width: 1600, height: 1066 },
  { id: 'mountain-lake', name: 'Mountain lake', width: 1600, height: 1066 },
  { id: 'ocean', name: 'Ocean', width: 1536, height: 1024 },
  { id: 'plant', name: 'Plant', width: 1024, height: 1536 },
  { id: 'portrait-man-sun', name: 'Portrait in sunlight', width: 1066, height: 1600 },
  { id: 'portrait-window', name: 'Portrait by a window', width: 1066, height: 1600 },
  { id: 'portrait', name: 'Portrait', width: 1024, height: 1536 },
  { id: 'runner-track', name: 'Runner on a track', width: 1066, height: 1600 },
  { id: 'runner', name: 'Runner', width: 1024, height: 1536 },
  { id: 'skater', name: 'Skater', width: 1024, height: 1536 },
  { id: 'sneaker-concrete', name: 'Sneaker on concrete', width: 1600, height: 1066 },
  { id: 'sneaker', name: 'Sneaker', width: 1024, height: 1024 },
  { id: 'studio', name: 'Studio', width: 1536, height: 1024 },
  { id: 'sushi', name: 'Sushi', width: 1536, height: 1024 },
];

const PHOTO_THUMBS = new Set([
  'archipelago', 'bread', 'city', 'coffee', 'concert', 'desk', 'dog', 'flowers', 'food', 'forest', 'friends', 'man',
  'ocean', 'plant', 'portrait', 'runner', 'skater', 'sneaker', 'studio', 'sushi',
]);
const base = import.meta.env.BASE_URL;
const photoUrl = (id: string) => `${base}library/photos/${id}.jpg`;
const previewUrl = (id: string) => `${base}library/${PHOTO_THUMBS.has(id) ? 'thumbs' : 'photos'}/${id}.jpg`;

export default function PhotosPanel() {
  const editor = useEditor();
  const [query, setQuery] = useState('');
  const photos = useMemo(() => {
    const q = query.trim().toLowerCase();
    return LOCAL_PHOTOS.filter((photo) => !q || `${photo.name} ${photo.id}`.toLowerCase().includes(q));
  }, [query]);
  const columns = useMemo(() => {
    const cols: LocalPhoto[][] = [[], []];
    const heights = [0, 0];
    for (const photo of photos) {
      const col = heights[0] <= heights[1] ? 0 : 1;
      cols[col].push(photo);
      heights[col] += photo.height / photo.width;
    }
    return cols;
  }, [photos]);

  const tile = (photo: LocalPhoto) => {
    const item: LibraryItem = {
      kind: 'photo',
      url: photoUrl(photo.id),
      name: photo.name,
      w: photo.width,
      h: photo.height,
      credit: 'OpenTempl sample library',
    };
    return (
      <div key={photo.id} className="photo-tile">
        <button
          className="tile"
          style={{ aspectRatio: `${photo.width} / ${photo.height}` }}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => addLibraryItem(editor, item)}
          {...dragProps(item)}
          title={`Add ${photo.name}`}
        >
          <img src={previewUrl(photo.id)} alt={photo.name} loading="lazy" draggable={false} />
        </button>
        <span className="photo-credit">Local sample · {photo.name}</span>
      </div>
    );
  };

  return (
    <>
      <Search value={query} onChange={setQuery} placeholder="Search local photos" />
      <p className="hint" style={{ margin: '8px 0 0' }}>
        These sample photos ship with the editor. Your own photos stay on this device; add them from Uploads.
      </p>
      {photos.length ? (
        <div className="photo-cols">
          {columns.map((column, index) => (
            <div key={index}>{column.map(tile)}</div>
          ))}
        </div>
      ) : (
        <p className="hint" style={{ marginTop: 14 }}>No local photos match that search.</p>
      )}
    </>
  );
}
