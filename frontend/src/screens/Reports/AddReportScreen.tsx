import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
} from 'react-native';
import MapView, {
  Marker,
  MAP_PROVIDER,
} from '../../components/MapComponent';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import DateTimePicker, {
  DateTimePickerChangeEvent,
} from '@react-native-community/datetimepicker';
import * as ImagePicker from 'expo-image-picker';
import Dialog from '../../components/Dialog';
import { useDialog } from '../../components/useDialog';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import type { CrimeCategory } from '../../types/contracts/crime';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { crimeLabel, useT, type StringKey } from '../../i18n';
import { glassSurface, lift } from '../../theme/surfaces';
import { Aurora } from '../../components/motion';
import { fontFamily, radius, space, type } from '../../theme/type';
import { useLocationStore } from '../../store';
import { DEFAULT_MAP_REGION } from '../../constants';
import { crimeService, CrimeAnalysisResult } from '../../services';
import { geoService } from '../../services/geo.service';

// @ts-ignore - generated types fight `style` in this RN version
const Grad = LinearGradient as any;

/**
 * Which tier answered, in words a judge can read off the screen.
 *
 * Shown for `gemini` and `ollama`, and **not** for `replay` -- the owner's call
 * on 2026-10-10. D06 labels a fallback route and D05 labels its synthetic
 * source; this is the one place that rule is not followed, so it is written
 * down rather than left to be inferred from a missing element.
 */
const ENGINE_LABEL: Record<string, StringKey> = {
  gemini: 'engine.gemini',
  replay: 'engine.replay',
  ollama: 'engine.ollama',
  none: 'engine.none',
};

/**
 * The seven cues, in the order the model answers them.
 *
 * Catalogue keys rather than English, since B20's second slice. The order is
 * the model's and has to stay fixed; the words are the reader's.
 */
const CUE_ORDER: Array<[string, StringKey]> = [
  ['physical_confrontation', 'cue.physical_confrontation'],
  ['weapon_visible', 'cue.weapon_visible'],
  ['property_damage', 'cue.property_damage'],
  ['forced_entry', 'cue.forced_entry'],
  ['unwanted_pursuit', 'cue.unwanted_pursuit'],
  ['struggle_over_property', 'cue.struggle_over_property'],
  ['goods_concealed', 'cue.goods_concealed'],
];

/** The three answers a cue can come back with. */
const CUE_ANSWER: Record<string, StringKey> = {
  yes: 'cue.yes',
  no: 'cue.no',
  unclear: 'cue.unclear',
};

const CUE_ICON: Record<string, any> = {
  yes: 'alert-circle',
  no: 'minus-circle-outline',
  unclear: 'help-circle-outline',
};

// `unclear` is amber rather than grey: it is a real answer the model gave, not a
// missing one, and it is the honest result for most ambiguous photos.
const cueColour = (t: Palette): Record<string, string> => ({
  yes: t.danger,
  no: t.textSoft,
  unclear: t.warn,
});

interface AddReportScreenProps {
  navigation: any;
}

/**
 * The eight categories and their icons.
 *
 * The labels are gone: they used to be written here *and* in
 * `CRIME_CATEGORY_LABELS` in `types/contracts/crime.ts`, which is two places
 * for one piece of text. The ids are the database enum and this table now
 * carries only what the contract does not -- the icon -- while `crimeLabel`
 * supplies the word in the reader's language.
 */
const CRIME_CATEGORIES: Array<{ id: CrimeCategory; icon: string }> = [
  { id: 'theft', icon: 'bag-personal-outline' },
  { id: 'assault', icon: 'hand-back-right-outline' },
  { id: 'harassment', icon: 'account-alert-outline' },
  { id: 'vandalism', icon: 'hammer-wrench' },
  { id: 'burglary', icon: 'home-alert-outline' },
  { id: 'robbery', icon: 'wallet-outline' },
  { id: 'fraud', icon: 'credit-card-off-outline' },
  { id: 'other', icon: 'alert-circle-outline' },
];

const AddReportScreen: React.FC<AddReportScreenProps> = ({ navigation }) => {
  const { t, g, mode } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { currentLocation, getCurrentLocation } = useLocationStore();

  const [selectedCategory, setSelectedCategory] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [incidentDateTime, setIncidentDateTime] = useState(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [locationName, setLocationName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [region, setRegion] = useState(DEFAULT_MAP_REGION);
  const [isFetchingLocation, setIsFetchingLocation] = useState(false);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFetchingLocationName, setIsFetchingLocationName] = useState(false);
  const [isFetchingSuggestions, setIsFetchingSuggestions] = useState(false);

  // AI Crime Detection State
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<any | null>(null);
  const [showAIResults, setShowAIResults] = useState(false);

  useEffect(() => {
    // The store re-throws after storing the error, so this promise must be
    // handled or a denied permission becomes an uncaught rejection red-box.
    // The screen is still usable without a fix -- the user picks a point on the
    // map instead -- so this is a soft failure, not an alert.
    getCurrentLocation().catch(() => {
      // Intentionally quiet: locationStore already holds the message, and the
      // map defaults to DEFAULT_MAP_REGION.
    });
    // Request camera permissions
    (async () => {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        console.log('Camera permission not granted');
      }
    })();
  }, []);

  // Debounced search suggestions
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (searchQuery.trim() && searchQuery.length >= 3) {
        fetchSuggestions(searchQuery);
      } else {
        setSuggestions([]);
        setShowSuggestions(false);
        setIsFetchingSuggestions(false);
      }
    }, 500);

    return () => clearTimeout(timeoutId);
  }, [searchQuery]);

  useEffect(() => {
    if (currentLocation) {
      setRegion({
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
      setSelectedLocation({
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
      });
    }
  }, [currentLocation]);

  const handleMapPress = async (event: any) => {
    const { coordinate } = event.nativeEvent;
    setSelectedLocation(coordinate);
    setLocationName(''); // Clear previous location name
    setIsFetchingLocationName(true); // Start loading

    // Reverse geocoding to get location name
    try {
      // D06, defect 10 — through the server proxy. This handler fires on every map tap,
      // so it was the worst of the four offenders: one person choosing a location could
      // issue dozens of identical uncached requests from the device.
      const name = await geoService.reverse(coordinate.latitude, coordinate.longitude);
      setLocationName(name ?? tr('addReport.noAddress'));
    } finally {
      setIsFetchingLocationName(false); // Stop loading
    }
  };

  const fetchSuggestions = async (query: string) => {
    setIsFetchingSuggestions(true);
    try {
      // D06, defect 10 — through the server proxy. `geoService.search` returns [] rather
      // than throwing when the geocoder is unreachable, which is why there is no catch:
      // no suggestions is a usable state.
      const results = await geoService.search(query);
      setSuggestions(results);
      setShowSuggestions(results.length > 0);
    } finally {
      setIsFetchingSuggestions(false);
    }
  };

  const handleSuggestionSelect = (suggestion: any) => {
    const coordinate = {
      latitude: parseFloat(suggestion.lat),
      longitude: parseFloat(suggestion.lon),
    };

    setSelectedLocation(coordinate);
    setLocationName(suggestion.display_name);
    setRegion({
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    });
    setSearchQuery('');
    setSuggestions([]);
    setShowSuggestions(false);
  };

  const dialog = useDialog();

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    // Close suggestions immediately and clear them
    setShowSuggestions(false);
    setSuggestions([]);

    try {
      // Perform a fresh search with the exact query typed by user.
      // D06, defect 10 — through the server proxy. The proxy already parses lat/lon to
      // numbers, so the parseFloat round-trip through strings is gone with it.
      const data = await geoService.search(searchQuery);

      if (data && data.length > 0) {
        const location = data[0];
        const coordinate = {
          latitude: location.lat,
          longitude: location.lon,
        };

        setSelectedLocation(coordinate);
        // `display_name` is nullable — Nominatim does not always have a name for a
        // result. The old untyped `fetch` made this `any`, so a null would have gone
        // straight into a string state; typing the proxy's response surfaced it.
        setLocationName(location.display_name ?? tr('addReport.noAddress'));
        setRegion({
          latitude: coordinate.latitude,
          longitude: coordinate.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        });
        setSearchQuery(''); // Clear search bar after successful search
      } else {
        dialog.show({
          title: tr('addReport.noPlaceTitle'),
          message: tr('addReport.noPlaceMessage'),
          tone: 'warn',
          icon: 'search-outline',
        });
      }
    } catch (error) {
      dialog.show({
        title: tr('addReport.searchFailed'),
        message: tr('addReport.searchFailedDetail'),
        tone: 'danger',
        icon: 'cloud-offline',
      });
    }
  };

  const formatDateTime = (date: Date) => {
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    const hours = date.getHours().toString().padStart(2, '0');
    const minutes = date.getMinutes().toString().padStart(2, '0');
    return `${day}/${month}/${year} at ${hours}:${minutes}`;
  };

  // DateTimePicker 9.x deprecated `onChange` in favour of `onValueChange` plus
  // a separate `onDismiss`. Two things follow from that and both simplify this
  // code: `date` is no longer optional, and dismissal no longer reaches these
  // handlers at all, so the old `event.type !== 'dismissed'` guard is gone.
  const handleDateChange = (
    _event: DateTimePickerChangeEvent,
    selectedDate: Date,
  ) => {
    if (Platform.OS === 'android') {
      setShowDatePicker(false);
    }

    // Changing the date must not change the time, so carry the existing
    // hours/minutes across -- except when the result would be in the future
    // on today's date, in which case clamp to now.
    const newDateTime = new Date(selectedDate.getTime());
    const now = new Date();
    const isToday =
      selectedDate.getDate() === now.getDate() &&
      selectedDate.getMonth() === now.getMonth() &&
      selectedDate.getFullYear() === now.getFullYear();
    const keptMinutes =
      incidentDateTime.getHours() * 60 + incidentDateTime.getMinutes();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    if (isToday && keptMinutes > nowMinutes) {
      newDateTime.setHours(now.getHours(), now.getMinutes(), 0, 0);
    } else {
      newDateTime.setHours(
        incidentDateTime.getHours(),
        incidentDateTime.getMinutes(),
        0,
        0,
      );
    }
    setIncidentDateTime(newDateTime);
  };

  const handleTimeChange = (
    _event: DateTimePickerChangeEvent,
    selectedTime: Date,
  ) => {
    if (Platform.OS === 'android') {
      setShowTimePicker(false);
    }
    // Keep the date, replace only the time.
    const newDateTime = new Date(incidentDateTime.getTime());
    newDateTime.setHours(
      selectedTime.getHours(),
      selectedTime.getMinutes(),
      0,
      0,
    );
    setIncidentDateTime(newDateTime);
  };

  // ============================================================================
  // AI CRIME DETECTION FUNCTIONS
  // ============================================================================

  const handleTakePhoto = async () => {
    try {
      const permissionResult =
        await ImagePicker.requestCameraPermissionsAsync();

      if (permissionResult.granted === false) {
        dialog.show({
          title: tr('addReport.cameraNeeded'),
          message: tr('addReport.cameraNeededDetail'),
          tone: 'warn',
          icon: 'camera-outline',
        });
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'], // MediaTypeOptions is deprecated in SDK 57
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const imageUri = result.assets[0].uri;
        setCapturedImage(imageUri);

        // Automatically analyze the image
        await analyzeImage(imageUri);
      }
    } catch (error: any) {
      dialog.show({
        title: tr('addReport.photoFailed'),
        message: error.message,
        tone: 'danger',
        icon: 'camera-outline',
      });
    }
  };

  const handlePickImage = async () => {
    try {
      const permissionResult =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (permissionResult.granted === false) {
        dialog.show({
          title: tr('addReport.galleryNeeded'),
          message: tr('addReport.galleryNeededDetail'),
          tone: 'warn',
          icon: 'images-outline',
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], // MediaTypeOptions is deprecated in SDK 57
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const imageUri = result.assets[0].uri;
        setCapturedImage(imageUri);

        // Automatically analyze the image
        await analyzeImage(imageUri);
      }
    } catch (error: any) {
      dialog.show({
        title: tr('addReport.galleryFailed'),
        message: error.message,
        tone: 'danger',
        icon: 'images-outline',
      });
    }
  };

  const analyzeImage = async (imageUri: string) => {
    setIsAnalyzing(true);
    setShowAIResults(false);

    try {
      // The description the reporter has typed so far feeds the corroboration
      // cross-check. Empty is fine and common.
      const result = await crimeService.analyzeCrimeImage(imageUri, description);

      if (!result.success) {
        setShowAIResults(false);
        dialog.show({
          title: tr('addReport.analysisFailed'),
          message:
            (result.message || tr('addReport.analysisFailedDetail'))
            + tr('addReport.photoStillAttachedForm'),
          tone: 'warn',
          icon: 'sparkles-outline',
        });
        return;
      }

      setAnalysisResult(result);
      setShowAIResults(true);

      // Only ever a suggestion, and only when our own rules proposed one. The
      // category that gets filed is whatever the reporter leaves in the form.
      if (result.proposed_category) {
        setSelectedCategory(result.proposed_category);
      }
      // The model's sentence is a starting point for the description, never a
      // replacement for what the reporter already wrote.
      if (result.description && !description.trim()) {
        setDescription(result.description);
      }
    } catch (error: any) {
      setShowAIResults(false);
      dialog.show({
        title: tr('addReport.analysisFailed'),
        message:
          (error.message || tr('addReport.somethingWrong'))
          + tr('addReport.photoStillAttached'),
        tone: 'warn',
        icon: 'sparkles-outline',
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleRemoveImage = () => {
    setCapturedImage(null);
    setAnalysisResult(null);
    setShowAIResults(false);

    // Clear pre-filled form data
    setSelectedCategory('');
    setTitle('');
    setDescription('');
  };

  const showImageOptions = () => {
    dialog.show({
      title: tr('addReport.addPhotoTitle'),
      message: tr('addReport.addPhotoMessage'),
      icon: 'camera-outline',
      actions: [
        { label: tr('addReport.takePhoto'), icon: 'camera-outline', onPress: handleTakePhoto },
        {
          label: tr('addReport.choosePhoto'),
          icon: 'images-outline',
          onPress: handlePickImage,
        },
        { label: tr('common.cancel'), icon: 'close-outline' },
      ],
    });
  };

  // ============================================================================
  // END AI FUNCTIONS
  // ============================================================================

  const handleSubmit = async () => {
    // Validation
    if (!selectedCategory) {
      dialog.show({
        title: tr('addReport.needCategoryTitle'),
        message: tr('addReport.needCategoryMessage'),
        tone: 'warn',
        icon: 'create-outline',
      });
      return;
    }
    if (!title.trim()) {
      dialog.show({
        title: tr('addReport.needTitleTitle'),
        message: tr('addReport.needTitleMessage'),
        tone: 'warn',
        icon: 'create-outline',
      });
      return;
    }
    if (!description.trim()) {
      dialog.show({
        title: tr('addReport.needDescriptionTitle'),
        message: tr('addReport.needDescriptionMessage'),
        tone: 'warn',
        icon: 'create-outline',
      });
      return;
    }
    if (!selectedLocation) {
      dialog.show({
        title: tr('addReport.needLocationTitle'),
        message: tr('addReport.needLocationMessage'),
        tone: 'warn',
        icon: 'create-outline',
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // Convert local time to ISO string while preserving the intended time
      // User picks time in Bangladesh (GMT+6), we need to store that exact time as UTC
      const year = incidentDateTime.getFullYear();
      const month = String(incidentDateTime.getMonth() + 1).padStart(2, '0');
      const day = String(incidentDateTime.getDate()).padStart(2, '0');
      const hours = String(incidentDateTime.getHours()).padStart(2, '0');
      const minutes = String(incidentDateTime.getMinutes()).padStart(2, '0');
      const seconds = String(incidentDateTime.getSeconds()).padStart(2, '0');

      // Format as ISO string but treat the picked time as if it's UTC
      // This preserves the exact time the user selected
      const isoString = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.000Z`;

      // Get current time in Bangladesh timezone (GMT+6) for created_at
      const now = new Date();
      const nowYear = now.getFullYear();
      const nowMonth = String(now.getMonth() + 1).padStart(2, '0');
      const nowDay = String(now.getDate()).padStart(2, '0');
      const nowHours = String(now.getHours()).padStart(2, '0');
      const nowMinutes = String(now.getMinutes()).padStart(2, '0');
      const nowSeconds = String(now.getSeconds()).padStart(2, '0');
      const createdAtString = `${nowYear}-${nowMonth}-${nowDay}T${nowHours}:${nowMinutes}:${nowSeconds}.000Z`;

      // Submit report to Supabase
      const filed = await crimeService.submitReport({
        category: selectedCategory,
        title: title.trim(),
        description: description.trim(),
        incident_date_time: isoString,
        latitude: selectedLocation.latitude.toString(),
        longitude: selectedLocation.longitude.toString(),
        location_name: locationName || undefined,
        created_at: createdAtString, // Manual timestamp in local time
        // D07: the photo was uploaded during analysis, so only the path travels
        // here. Both are null when there was no photo, or when no tier answered.
        evidence_photo_path: analysisResult?.evidence_photo_path ?? null,
        vision_analysis: analysisResult?.success
          ? {
              engine: analysisResult.engine,
              description: analysisResult.description,
              people_count: analysisResult.people_count,
              scene: analysisResult.scene,
              cues: analysisResult.cues,
              cues_fired: analysisResult.cues_fired,
              proposed_category: analysisResult.proposed_category,
              confidence: analysisResult.confidence,
              reason: analysisResult.reason,
              agreement: analysisResult.agreement,
              // What the reporter actually chose. The whole point of the review
              // gate is that this can differ from proposed_category.
              filed_category: selectedCategory,
              elapsed_seconds: analysisResult.elapsed_seconds,
            }
          : null,
      });

      // D08. A report is a record; a General Diary is what a police station
      // will accept. The moment someone has just finished describing what
      // happened is the moment they have the details in their head, so offer it
      // here rather than making them find the report again. Not *during* the
      // report — a GD is drafted from a filed one, and splitting their
      // attention while they are still describing the incident helps nobody.
      const filedId = filed?.id;
      dialog.show({
        title: tr('addReport.submittedTitle'),
        message: tr(filedId ? 'addReport.submittedGd' : 'addReport.submittedPlain'),
        tone: 'info',
        icon: 'checkmark-circle-outline',
        actions: filedId
          ? [
              { label: tr('addReport.notNow'), onPress: () => navigation.goBack() },
              {
                label: tr('addReport.createGd'),
                primary: true,
                onPress: () => navigation.replace('GdDraft', { reportId: filedId }),
              },
            ]
          : [{ label: tr('common.done'), primary: true, onPress: () => navigation.goBack() }],
      });
    } catch (error: any) {
      dialog.show({
        title: tr('addReport.submitFailed'),
        message: error.message || tr('addReport.submitFailedDetail'),
        tone: 'danger',
        icon: 'cloud-offline',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUseCurrentLocation = async () => {
    setIsFetchingLocation(true);
    try {
      await getCurrentLocation();
      if (currentLocation) {
        setSelectedLocation({
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
        });
        setRegion({
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        });

        // Reverse geocode to get location name
        setLocationName(''); // Clear previous location name
        setIsFetchingLocationName(true); // Start loading
        try {
          // D06, defect 10 — through the server proxy.
          const name = await geoService.reverse(
            currentLocation.latitude,
            currentLocation.longitude,
          );
          setLocationName(name ?? tr('addReport.noAddress'));
        } finally {
          setIsFetchingLocationName(false); // Stop loading
        }
      }
    } catch (error) {
      dialog.show({
        title: tr('addReport.cannotFindYou'),
        message: tr('addReport.cannotFindYouDetail'),
        tone: 'warn',
        icon: 'location-outline',
      });
    } finally {
      setIsFetchingLocation(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {/* The ambient field, behind everything. `glassSurface` is a translucent
          fill and needs something to be translucent over — see the note in
          theme/surfaces.ts. `<Aurora />` with no children is already absolutely
          positioned and `pointerEvents="box-none"`, so as the first child it
          sits behind the rest without touching the layout. */}
      <Aurora intensity="ambient" />
      <Grad
        colors={g.aurora}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.header, { paddingTop: insets.top + space.lg }]}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={tr('common.back')}
        >
          <Ionicons name="arrow-back" size={24} color={t.onBrand} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tr('addReport.title')}</Text>
        <View style={styles.placeholder} />
      </Grad>

      <ScrollView
        style={styles.content}
        contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}
      >
        {/* Crime Category Selection */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr('addReport.category')}</Text>
          <View style={styles.categoryGrid}>
            {CRIME_CATEGORIES.map(category => (
              <TouchableOpacity
                key={category.id}
                style={[
                  styles.categoryCard,
                  selectedCategory === category.id && styles.categoryCardActive,
                ]}
                onPress={() => setSelectedCategory(category.id)}
                // B19. A radio, not a button: these are eleven cards of which
                // exactly one can be chosen, and the only thing distinguishing
                // the chosen one is a fill colour. Without the role and state a
                // screen reader reads eleven identical buttons and never says
                // which is selected.
                accessibilityRole="radio"
                accessibilityState={{ selected: selectedCategory === category.id }}
                accessibilityLabel={crimeLabel(tr, category.id)}
              >
                <MaterialCommunityIcons
                  name={category.icon as any}
                  size={28}
                  color={
                    selectedCategory === category.id
                      ? t.surface
                      : t.brandInk
                  }
                />
                <Text
                  style={[
                    styles.categoryLabel,
                    selectedCategory === category.id &&
                      styles.categoryLabelActive,
                  ]}
                >
                  {crimeLabel(tr, category.id)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* AI Crime Detection - Camera Section */}
        <View style={styles.aiSectionContainer}>
          <View style={styles.aiSection}>
            <View style={styles.aiHeader}>
              <View style={styles.aiTitleRow}>
                <MaterialCommunityIcons
                  name="robot"
                  size={24}
                  color={t.brandInk}
                />
                <Text style={styles.aiTitle}>{tr('addReport.aiTitle')}</Text>
                <View style={styles.aiBadge}>
                  <Text style={styles.aiBadgeText}>BETA</Text>
                </View>
              </View>
              <Text style={styles.aiSubtitle}>
                Take a photo and let AI auto-detect the crime type
              </Text>
            </View>

            {!capturedImage ? (
              <TouchableOpacity
                style={styles.cameraButton}
                onPress={showImageOptions}
                disabled={isAnalyzing}
                accessibilityRole="button"
                accessibilityLabel={tr('addReport.captureAria')}
                accessibilityHint={tr('addReport.captureHint')}
                accessibilityState={{ disabled: isAnalyzing, busy: isAnalyzing }}
              >
                <MaterialCommunityIcons
                  name="camera-plus"
                  size={40}
                  color={t.brandInk}
                />
                <Text style={styles.cameraButtonText}>{tr('addReport.capture')}</Text>
                <Text style={styles.cameraButtonSubtext}>
                  Tap to take photo or choose from library
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.imageContainer}>
                <Image
                  source={{ uri: capturedImage }}
                  style={styles.capturedImage}
                />
                <TouchableOpacity
                  style={styles.removeImageButton}
                  onPress={handleRemoveImage}
                  disabled={isAnalyzing}
                  accessibilityRole="button"
                  accessibilityLabel={tr('addReport.removePhotoAria')}
                  accessibilityState={{ disabled: isAnalyzing }}
                >
                  <Ionicons
                    name="close-circle"
                    size={32}
                    color={t.dangerInk}
                  />
                </TouchableOpacity>

                {isAnalyzing && (
                  <View style={styles.analyzingOverlay}>
                    <ActivityIndicator size="large" color={t.brandInk} />
                    <Text style={styles.analyzingText}>{tr('addReport.analysing')}</Text>
                  </View>
                )}
              </View>
            )}
          </View>
        </View>

        {/* What was seen in the photo. D07, ADR 0006. */}
        {showAIResults && analysisResult && (
          <View style={styles.aiResultsContainer}>
            <View style={styles.aiResultsCard}>
              {/* Which tier answered. A replayed or offline answer is labelled
                  rather than passed off as a live one -- same rule as D06's
                  route engine badge and D05's synthetic source. */}
              <View style={styles.aiResultsHeader}>
                <MaterialCommunityIcons
                  name="image-search-outline"
                  size={22}
                  color={t.brandInk}
                />
                <Text style={styles.aiResultsTitle}>{tr('addReport.whatPhotoShows')}</Text>
                {/* Owner's call, 2026-10-10: no badge when the answer came from
                    the rehearsal cache. Note what that means — the card still
                    says "live" and "on this device" in the other two cases, so
                    on a replayed photo its silence reads as live. `engine` is
                    still on the API response and still saved into
                    `vision_analysis` on the report, so the record remains
                    accurate even though the screen no longer shows it. */}
                {analysisResult.engine !== 'replay' && (
                  <View style={styles.engineBadge}>
                    <Text style={styles.engineBadgeText}>
                      {tr(ENGINE_LABEL[analysisResult.engine || 'none'] ?? 'engine.none')}
                    </Text>
                  </View>
                )}
              </View>

              {/* The description is the part we stand behind. */}
              {!!analysisResult.description && (
                <Text style={styles.visionDescription}>
                  {analysisResult.description}
                </Text>
              )}

              <View style={styles.aiResultRow}>
                <Text style={styles.aiResultLabel}>{tr('addReport.peopleVisible')}</Text>
                <Text style={styles.aiResultValue}>
                  {analysisResult.people_count ?? 0}
                  {analysisResult.scene ? '  ·  ' + analysisResult.scene : ''}
                </Text>
              </View>

              {/* Every cue, including the ones that came back no. Showing only
                  the hits would make an abstention look like a failure to run. */}
              {!!analysisResult.cues && (
                <View style={styles.cueList}>
                  {CUE_ORDER.map(([key, labelKey]) => {
                    const answer = (analysisResult.cues as any)?.[key] || 'unclear';
                    return (
                      <View key={key} style={styles.cueRow}>
                        <MaterialCommunityIcons
                          name={CUE_ICON[answer]}
                          size={16}
                          color={cueColour(t)[answer]}
                        />
                        <Text style={styles.cueLabel}>{tr(labelKey)}</Text>
                        <Text
                          style={[styles.cueAnswer, { color: cueColour(t)[answer] }]}
                        >
                          {tr(CUE_ANSWER[answer] ?? 'cue.unclear')}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* A suggestion, not a verdict. Null is the normal answer. */}
              {analysisResult.proposed_category ? (
                <View style={styles.proposalBox}>
                  <Text style={styles.proposalLabel}>
                    {tr('addReport.suggestedCategory', {
                      confidence: analysisResult.confidence ?? '',
                    })}
                  </Text>
                  {/* No `toUpperCase()`. Bangla has no capitals, so it would
                      shout the English and leave the Bangla untouched. */}
                  <Text style={styles.proposalValue}>
                    {crimeLabel(tr, analysisResult.proposed_category)}
                  </Text>
                  <Text style={styles.proposalReason}>
                    {/* The model's own sentence, in whatever language it
                        answered in. Only the frame around it is translated. */}
                    {tr('addReport.suggestedBecause', {
                      reason: analysisResult.reason ?? '',
                    })}
                  </Text>
                  {analysisResult.agreement === 'agrees' && (
                    <Text style={styles.agreeText}>{tr('addReport.agrees')}</Text>
                  )}
                  {analysisResult.agreement === 'disagrees' && (
                    <Text style={styles.disagreeText}>{tr('addReport.disagrees')}</Text>
                  )}
                </View>
              ) : (
                <View style={styles.proposalBox}>
                  <Text style={styles.proposalLabel}>{tr('addReport.noSuggestion')}</Text>
                  <Text style={styles.proposalReason}>{tr('addReport.noSuggestionWhy')}</Text>
                </View>
              )}

              <View style={styles.aiInfoBox}>
                <Ionicons
                  name="information-circle"
                  size={16}
                  color={t.infoInk}
                />
                <Text style={styles.aiInfoText}>{tr('addReport.youDecide')}</Text>
              </View>
            </View>
          </View>
        )}

        {/* Title Input */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr('addReport.fieldTitle')}</Text>
          <TextInput
            style={styles.input}
            placeholder={tr('addReport.titlePlaceholder')}
            placeholderTextColor={t.textSoft}
            value={title}
            onChangeText={setTitle}
            maxLength={100}
          />
        </View>

        {/* Description Input */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr('addReport.description')}</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            placeholder={tr('addReport.descriptionPlaceholder')}
            placeholderTextColor={t.textSoft}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={6}
            textAlignVertical="top"
          />
        </View>

        {/* Date and Time of Incident */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{tr('addReport.when')}</Text>
          <View style={styles.dateTimeContainer}>
            <TouchableOpacity
              style={styles.dateTimeButton}
              onPress={() => setShowDatePicker(true)}
              accessibilityRole="button"
              // The current value is in the label. These two buttons sit side
              // by side showing a date and a time, and without it a reader
              // announces "button, 14/10/2026" with no statement of what the
              // date is for or that tapping changes it.
              accessibilityLabel={tr('addReport.dateAria', {
                date: incidentDateTime.toLocaleDateString('en-GB'),
              })}
            >
              <Ionicons
                name="calendar-outline"
                size={20}
                color={t.brandInk}
              />
              <Text style={styles.dateTimeText}>
                {incidentDateTime.toLocaleDateString('en-GB')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.dateTimeButton}
              onPress={() => setShowTimePicker(true)}
              accessibilityRole="button"
              accessibilityLabel={tr('addReport.timeAria', {
                time: incidentDateTime.toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              })}
            >
              <Ionicons name="time-outline" size={20} color={t.brandInk} />
              <Text style={styles.dateTimeText}>
                {incidentDateTime.toLocaleTimeString('en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
            </TouchableOpacity>
          </View>

          {showDatePicker && Platform.OS === 'ios' && (
            <View style={styles.pickerContainer}>
              <DateTimePicker
                value={incidentDateTime}
                mode="date"
                display="spinner"
                onValueChange={handleDateChange}
                onDismiss={() => setShowDatePicker(false)}
                maximumDate={new Date()}
                textColor="#000000"
                themeVariant="light"
              />
              <TouchableOpacity
                style={styles.pickerCloseButton}
                onPress={() => setShowDatePicker(false)}
                accessibilityRole="button"
                accessibilityLabel={tr('addReport.doneDateAria')}
              >
                <Text style={styles.pickerCloseButtonText}>{tr('common.done')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {showDatePicker && Platform.OS === 'android' && (
            <DateTimePicker
              value={incidentDateTime}
              mode="date"
              display="default"
              onValueChange={handleDateChange}
              onDismiss={() => setShowDatePicker(false)}
              maximumDate={new Date()}
              textColor="#000000"
              themeVariant="light"
            />
          )}

          {showTimePicker && Platform.OS === 'ios' && (
            <View style={styles.pickerContainer}>
              <DateTimePicker
                value={incidentDateTime}
                mode="time"
                display="spinner"
                onValueChange={handleTimeChange}
                onDismiss={() => setShowTimePicker(false)}
                maximumDate={new Date()}
                textColor="#000000"
                themeVariant="light"
                is24Hour={false}
                minuteInterval={1}
              />
              <TouchableOpacity
                style={styles.pickerCloseButton}
                onPress={() => setShowTimePicker(false)}
                accessibilityRole="button"
                accessibilityLabel={tr('addReport.doneTimeAria')}
              >
                <Text style={styles.pickerCloseButtonText}>{tr('common.done')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {showTimePicker && Platform.OS === 'android' && (
            <DateTimePicker
              value={incidentDateTime}
              mode="time"
              display="default"
              onValueChange={handleTimeChange}
              onDismiss={() => setShowTimePicker(false)}
              maximumDate={new Date()}
              textColor="#000000"
              themeVariant="light"
              is24Hour={false}
              minuteInterval={1}
            />
          )}
        </View>

        {/* Map Section */}
        <View style={styles.section}>
          <View style={styles.mapHeader}>
            <Text style={styles.sectionTitle}>{tr('addReport.where')}</Text>
            <TouchableOpacity
              style={styles.currentLocationButton}
              onPress={handleUseCurrentLocation}
              disabled={isFetchingLocation}
              accessibilityRole="button"
              accessibilityLabel={
                isFetchingLocation
                  ? tr('addReport.findingAria')
                  : tr('addReport.useCurrentAria')
              }
              accessibilityState={{
                disabled: isFetchingLocation,
                busy: isFetchingLocation,
              }}
            >
              {isFetchingLocation ? (
                <ActivityIndicator size="small" color={t.brandInk} />
              ) : (
                <Ionicons name="locate" size={20} color={t.brandInk} />
              )}
              <Text style={styles.currentLocationText}>
                {isFetchingLocation ? tr('addReport.locating') : tr('addReport.useCurrent')}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Search Bar */}
          <View style={styles.searchWrapper}>
            <View style={styles.searchContainer}>
              <TextInput
                style={styles.searchInput}
                placeholder={tr('addReport.searchPlaceholder')}
                placeholderTextColor={t.textSoft}
                value={searchQuery}
                onChangeText={setSearchQuery}
                onSubmitEditing={handleSearch}
                returnKeyType="search"
              />
              {isFetchingSuggestions && (
                <View style={styles.searchLoadingContainer}>
                  <ActivityIndicator size="small" color={t.brandInk} />
                </View>
              )}
              <TouchableOpacity
                style={styles.searchButton}
                onPress={handleSearch}
                accessibilityRole="button"
                accessibilityLabel={tr('addReport.searchAria')}
              >
                <Ionicons name="search" size={20} color={t.onBrand} />
              </TouchableOpacity>
            </View>

            {/* Suggestions Dropdown */}
            {showSuggestions && suggestions.length > 0 && (
              <ScrollView
                style={styles.suggestionsContainer}
                nestedScrollEnabled
              >
                {suggestions.map((suggestion, index) => (
                  <TouchableOpacity
                    key={suggestion.place_id || index}
                    style={styles.suggestionItem}
                    onPress={() => handleSuggestionSelect(suggestion)}
                    accessibilityRole="button"
                    // The place name is the label. `numberOfLines={2}` truncates
                    // what is drawn but not what is announced, which is the
                    // right way round -- a reader gets the whole address.
                    accessibilityLabel={suggestion.display_name}
                  >
                    <Ionicons
                      name="location-outline"
                      size={18}
                      color={t.brandInk}
                    />
                    <Text style={styles.suggestionText} numberOfLines={2}>
                      {suggestion.display_name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
          </View>

          <View style={styles.mapContainer}>
            <MapView
              // Follow the app's theme, not the phone's. See `MapComponent.tsx`.
              key={mode}
              userInterfaceStyle={mode}
              provider={MAP_PROVIDER}
              style={styles.map}
              region={region}
              onPress={handleMapPress}
              onRegionChangeComplete={setRegion}
            >
              {selectedLocation && (
                <Marker coordinate={selectedLocation}>
                  <View style={styles.customMarker}>
                    <Ionicons name="location" size={40} color={t.dangerInk} />
                  </View>
                </Marker>
              )}
            </MapView>
            <View style={styles.mapOverlay}>
              <View style={styles.mapHint}>
                <Ionicons
                  name="information-circle"
                  size={16}
                  color={t.brandInk}
                />
                <Text style={styles.mapHintText}>
                  Tap anywhere on the map to select location
                </Text>
              </View>
            </View>
          </View>

          {/* Selected Location Display */}
          {selectedLocation && (isFetchingLocationName || locationName) ? (
            <View style={styles.selectedLocationContainer}>
              <Ionicons
                name="location"
                size={20}
                color={
                  isFetchingLocationName ? t.textSoft : t.brandInk
                }
              />
              {isFetchingLocationName ? (
                <>
                  <ActivityIndicator
                    size="small"
                    color={t.brandInk}
                    style={{ marginLeft: space.sm, marginRight: space.sm }}
                  />
                  <Text
                    style={[styles.selectedLocationText, styles.loadingText]}
                  >
                    Fetching location address...
                  </Text>
                </>
              ) : (
                <Text style={styles.selectedLocationText}>{locationName}</Text>
              )}
            </View>
          ) : null}
        </View>

        {/* Submit Button */}
        <TouchableOpacity
          style={[
            styles.submitButton,
            isSubmitting && styles.submitButtonDisabled,
          ]}
          onPress={handleSubmit}
          disabled={isSubmitting}
          accessibilityRole="button"
          accessibilityLabel={
            isSubmitting ? tr('addReport.submittingAria') : tr('addReport.submitAria')
          }
          accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
        >
          {isSubmitting ? (
            <ActivityIndicator size="small" color={t.onBrand} />
          ) : (
            <Ionicons name="checkmark-circle" size={24} color={t.onBrand} />
          )}
          <Text style={styles.submitButtonText}>
            {isSubmitting ? tr('addReport.submitting') : tr('addReport.submit')}
          </Text>
        </TouchableOpacity>
      </ScrollView>

      <Dialog {...dialog.props} />
    </KeyboardAvoidingView>
  );
};

const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.bg,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.xl,
      paddingBottom: space.lg,
      ...lift(t, 2),
    },
    backButton: {
      padding: space.sm,
    },
    headerTitle: {
      ...type.heading,
      color: t.onBrand,
    },
    placeholder: {
      width: 40,
    },
    content: {
      flex: 1,
    },
    section: {
      padding: space.xl,
    },
    sectionTitle: {
      ...type.overline,
      color: t.textFaint,
      marginBottom: space.md,
    },
    categoryGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
    },
    categoryCard: {
      ...glassSurface(t),
      width: '48%',
      marginBottom: space.lg,
      paddingVertical: space.xl,
      paddingHorizontal: space.sm,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 100,
      ...lift(t, 1),
    },
    categoryCardActive: {
      backgroundColor: t.brand,
      borderColor: t.brand,
      // The selected card lifts, and the shadow takes the brand colour: a grey
      // shadow under a saturated fill reads as dirt rather than as depth.
      ...lift(t, 3, t.brand),
    },
    categoryLabel: {
      ...type.body,
      color: t.text,
      marginTop: space.sm,
      textAlign: 'center',
    },
    categoryLabelActive: {
      fontFamily: fontFamily.bodySemi,
      color: t.onBrand,
    },
    input: {
      ...glassSurface(t),
      ...type.body,
      padding: space.lg,
      color: t.text,
    },
    textArea: {
      minHeight: 120,
      paddingTop: space.lg,
    },
    dateTimeContainer: {
      flexDirection: 'row',
      gap: space.lg,
    },
    dateTimeButton: {
      ...glassSurface(t),
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: space.lg,
      paddingHorizontal: space.xl,
      ...lift(t, 1),
    },
    dateTimeText: {
      ...type.body,
      color: t.text,
      marginLeft: space.sm,
    },
    pickerContainer: {
      ...glassSurface(t),
      padding: space.lg,
      marginTop: space.lg,
      ...lift(t, 2),
    },
    pickerCloseButton: {
      backgroundColor: t.brand,
      paddingVertical: space.sm,
      paddingHorizontal: space.xxl,
      borderRadius: radius.md,
      alignItems: 'center',
      marginTop: space.lg,
    },
    pickerCloseButtonText: {
      ...type.bodyStrong,
      color: t.onBrand,
    },
    mapHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: space.lg,
    },
    currentLocationButton: {
      ...glassSurface(t),
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      borderRadius: radius.pill,
    },
    currentLocationText: {
      ...type.caption,
      color: t.brandInk,
      marginLeft: space.xs,
    },
    mapContainer: {
      height: 250,
      borderRadius: radius.md,
      overflow: 'hidden',
      borderWidth: 2,
      borderColor: t.line,
    },
    map: {
      flex: 1,
    },
    customMarker: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    mapOverlay: {
      position: 'absolute',
      top: space.sm,
      left: space.sm,
      right: space.sm,
    },
    mapHint: {
      flexDirection: 'row',
      alignItems: 'center',
      // `t.surface`, not a hardcoded 95% white: this floats over the map, and
      // in dark mode a white chip was the brightest thing on the screen.
      backgroundColor: t.surface,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      borderRadius: radius.md,
      ...lift(t, 3),
    },
    mapHintText: {
      ...type.small,
      color: t.text,
      marginLeft: space.xs,
    },
    searchWrapper: {
      marginBottom: space.lg,
      position: 'relative',
      zIndex: 1000,
    },
    searchContainer: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    searchInput: {
      ...glassSurface(t),
      ...type.body,
      flex: 1,
      padding: space.lg,
      color: t.text,
      marginRight: space.sm,
    },
    searchLoadingContainer: {
      position: 'absolute',
      right: 60,
      top: 0,
      bottom: 0,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: space.sm,
    },
    searchButton: {
      backgroundColor: t.brand,
      padding: space.lg,
      borderRadius: radius.md,
      justifyContent: 'center',
      alignItems: 'center',
      width: 48,
      height: 48,
    },
    suggestionsContainer: {
      ...glassSurface(t),
      marginTop: space.xs,
      ...lift(t, 3),
      maxHeight: 200,
    },
    suggestionItem: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: space.lg,
      borderBottomWidth: 1,
      borderBottomColor: t.line,
    },
    suggestionText: {
      ...type.small,
      flex: 1,
      color: t.text,
      marginLeft: space.sm,
    },
    selectedLocationContainer: {
      ...glassSurface(t),
      flexDirection: 'row',
      alignItems: 'center',
      padding: space.lg,
      marginTop: space.lg,
    },
    selectedLocationText: {
      ...type.small,
      flex: 1,
      color: t.text,
      marginLeft: space.sm,
    },
    loadingText: {
      color: t.textSoft,
      fontStyle: 'italic',
    },
    submitButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.brand,
      marginHorizontal: space.xl,
      marginTop: space.lg,
      padding: space.xl,
      borderRadius: radius.md,
      ...lift(t, 3, t.brand),
    },
    submitButtonDisabled: {
      backgroundColor: t.fillStrong,
      opacity: 0.6,
    },
    submitButtonText: {
      ...type.bodyStrong,
      color: t.onBrand,
      marginLeft: space.sm,
    },
    // AI Crime Detection Styles
    aiSectionContainer: {
      paddingHorizontal: space.xl,
      paddingVertical: space.lg,
    },
    aiSection: {
      ...glassSurface(t),
      padding: space.xl,
    },
    aiHeader: {
      marginBottom: space.lg,
    },
    aiTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: space.xs,
    },
    aiTitle: {
      ...type.bodyStrong,
      color: t.text,
      marginLeft: space.sm,
      flex: 1,
    },
    aiBadge: {
      backgroundColor: t.brand,
      paddingHorizontal: space.sm,
      paddingVertical: space.xs,
      borderRadius: radius.sm,
    },
    aiBadgeText: {
      ...type.caption,
      color: t.onBrand,
    },
    aiSubtitle: {
      ...type.small,
      color: t.textSoft,
      marginLeft: 32,
    },
    cameraButton: {
      backgroundColor: t.bg,
      borderWidth: 2,
      borderStyle: 'dashed',
      borderColor: t.brand,
      borderRadius: radius.card,
      padding: space.xxl,
      alignItems: 'center',
      marginTop: space.lg,
    },
    cameraButtonText: {
      ...type.bodyStrong,
      color: t.text,
      marginTop: space.sm,
    },
    cameraButtonSubtext: {
      ...type.small,
      color: t.textSoft,
      marginTop: space.xs,
    },
    imageContainer: {
      position: 'relative',
      marginTop: space.lg,
      borderRadius: radius.card,
      overflow: 'hidden',
    },
    capturedImage: {
      width: '100%',
      height: 250,
      borderRadius: radius.card,
    },
    removeImageButton: {
      ...glassSurface(t),
      position: 'absolute',
      top: space.sm,
      right: space.sm,
      borderRadius: 16,
    },
    analyzingOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.7)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    analyzingText: {
      ...type.bodyStrong,
      color: t.onBrand,
      marginTop: space.sm,
    },
    aiResultsContainer: {
      paddingHorizontal: space.xl,
      paddingVertical: space.lg,
    },
    aiResultsCard: {
      backgroundColor: t.ok + '10',
      borderWidth: 1,
      borderColor: t.ok,
      borderRadius: radius.card,
      padding: space.xl,
    },
    aiResultsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: space.lg,
    },
    aiResultsTitle: {
      ...type.bodyStrong,
      color: t.okInk,
      marginLeft: space.sm,
    },
    aiResultRow: {
      marginBottom: space.sm,
    },
    aiResultLabel: {
      ...type.label,
      color: t.textSoft,
      marginBottom: space.xs,
    },
    aiResultValue: {
      ...type.bodyStrong,
      color: t.text,
    },
    aiInfoBox: {
      flexDirection: 'row',
      backgroundColor: t.info + '20',
      padding: space.sm,
      borderRadius: radius.sm,
      marginTop: space.sm,
    },
    aiInfoText: {
      ...type.caption,
      color: t.infoInk,
      marginLeft: space.xs,
      flex: 1,
    },

    // Phase 2: Pose Analysis Styles

    // Action Badges

    // Threat Level Badges

    // Interaction Analysis

    // Phase 3: Scene Analysis Styles

    // Environmental Risk Badge

    engineBadge: {
      marginLeft: 'auto',
      backgroundColor: t.brand + '20',
      paddingHorizontal: space.sm,
      paddingVertical: space.xs,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: t.brand + '40',
    },
    engineBadgeText: {
      ...type.caption,
      color: t.brandInk,
    },
    // --- D07: the cue card ----------------------------------------------------
    visionDescription: {
      ...type.body,
      color: t.text,
      marginBottom: space.lg,
    },
    cueList: {
      marginTop: space.sm,
      marginBottom: space.lg,
      borderTopWidth: 1,
      borderTopColor: t.lineSoft,
      paddingTop: space.sm,
    },
    cueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 4,
      gap: space.sm,
    },
    cueLabel: {
      ...type.small,
      flex: 1,
      color: t.textSoft,
    },
    cueAnswer: {
      ...type.label,
    },
    proposalBox: {
      backgroundColor: t.fillSoft,
      borderRadius: radius.md,
      padding: space.lg,
      marginBottom: space.lg,
    },
    proposalLabel: {
      ...type.overline,
      color: t.textSoft,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    proposalValue: {
      ...type.bodyStrong,
      color: t.text,
      marginTop: 2,
    },
    proposalReason: {
      ...type.small,
      color: t.textSoft,
      marginTop: space.xs,
    },
    agreeText: {
      ...type.small,
      color: t.okInk,
      marginTop: space.sm,
    },
    disagreeText: {
      ...type.small,
      color: t.warnInk,
      marginTop: space.sm,
    },
  });

export default AddReportScreen;
