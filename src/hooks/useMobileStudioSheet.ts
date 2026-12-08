import { useCallback, useEffect, useRef, useState } from 'react';

export type MobileSheetState = 'collapsed' | 'half' | 'tall';

const MOBILE_QUERY = '(max-width: 1023px)';

function readIsMobile(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_QUERY).matches;
}

function readViewportHeight(): number {
  if (typeof window === 'undefined') return 900;
  return window.visualViewport?.height ?? window.innerHeight;
}

export function useMobileStudioSheet({ isTextEditing }: { isTextEditing: boolean }) {
  const [isMobile, setIsMobile] = useState<boolean>(readIsMobile);
  const [sheetState, setSheetState] = useState<MobileSheetState>('collapsed');
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState<boolean>(false);

  const editBaselineHeightRef = useRef<number>(readViewportHeight());
  const wasEditingRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(MOBILE_QUERY);
    const update = () => {
      setIsMobile(media.matches);
      if (!media.matches) {
        setMoreMenuOpen(false);
        setIsKeyboardOpen(false);
      }
    };
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!isMobile || !isTextEditing) {
      wasEditingRef.current = false;
      setIsKeyboardOpen(false);
      return;
    }

    const currentHeight = readViewportHeight();
    if (!wasEditingRef.current) {
      wasEditingRef.current = true;
      editBaselineHeightRef.current = Math.max(window.innerHeight, currentHeight);
    }

    const evaluateKeyboard = () => {
      const vh = readViewportHeight();
      const dropped = editBaselineHeightRef.current - vh >= 120;
      setIsKeyboardOpen(vh <= 580 || dropped);
    };

    evaluateKeyboard();
    const vv = window.visualViewport;
    window.addEventListener('resize', evaluateKeyboard);
    vv?.addEventListener('resize', evaluateKeyboard);
    return () => {
      window.removeEventListener('resize', evaluateKeyboard);
      vv?.removeEventListener('resize', evaluateKeyboard);
    };
  }, [isMobile, isTextEditing]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [moreMenuOpen]);

  const openSheet = useCallback((mode: 'half' | 'tall' = 'half') => {
    setMoreMenuOpen(false);
    setSheetState(prev => (mode === 'tall' ? 'tall' : prev === 'tall' ? 'tall' : 'half'));
  }, []);

  const openExportSheet = useCallback(() => {
    setMoreMenuOpen(false);
    setSheetState(readViewportHeight() <= 540 ? 'tall' : 'half');
  }, []);

  const shrinkToHalf = useCallback(() => {
    setMoreMenuOpen(false);
    setSheetState('half');
  }, []);

  const collapseSheet = useCallback(() => {
    setMoreMenuOpen(false);
    setSheetState('collapsed');
  }, []);

  const toggleTall = useCallback(() => {
    setMoreMenuOpen(false);
    setSheetState(prev => (prev === 'tall' ? 'half' : 'tall'));
  }, []);

  const handleTabPress = useCallback(
    <T extends string>(
      tab: T,
      currentTab: T,
      currentlyEditingText: boolean,
      onSwitchTab: (next: T) => void
    ) => {
      setMoreMenuOpen(false);
      if (!isMobile) {
        onSwitchTab(tab);
        return;
      }
      // During inline text editing, tapping an already-active tab (e.g. finishTextEditing)
      // must commit and keep the sheet open so follow-up typography controls remain visible.
      if (currentlyEditingText) {
        onSwitchTab(tab);
        setSheetState(prev => (prev === 'collapsed' ? 'half' : prev));
        return;
      }
      if (tab === currentTab && sheetState !== 'collapsed') {
        setSheetState('collapsed');
        return;
      }
      onSwitchTab(tab);
      setSheetState(prev => (prev === 'tall' || (tab === 'export' && readViewportHeight() <= 540) ? 'tall' : 'half'));
    },
    [isMobile, sheetState]
  );

  return {
    isMobile,
    sheetState,
    setSheetState,
    isKeyboardOpen,
    moreMenuOpen,
    setMoreMenuOpen,
    openSheet,
    openExportSheet,
    shrinkToHalf,
    collapseSheet,
    toggleTall,
    handleTabPress,
  };
}
