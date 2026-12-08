import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface MapLayers {
  routes: boolean
  checkpoints: boolean
  weather: boolean
}

interface UiState {
  layers: MapLayers
  setLayer: (layer: keyof MapLayers, visible: boolean) => void
  resetLayers: () => void
}

const defaultLayers: MapLayers = {
  routes: true,
  checkpoints: true,
  weather: true,
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      layers: defaultLayers,
      setLayer: (layer, visible) =>
        set((state) => ({ layers: { ...state.layers, [layer]: visible } })),
      resetLayers: () => set({ layers: defaultLayers }),
    }),
    {
      name: 'stormhaul-ui',
      partialize: (state) => ({ layers: state.layers }),
    },
  ),
)
