import React from 'react';
import { Modal, View, Image, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppLocked } from '../../AppLockGate';

// A receipt on the whole screen, on black in both themes.
const PhotoViewer = ({ uri, onClose }) => {
  // A modal would sit above the lock screen, so hide it while locked.
  const locked = useAppLocked();
  return (
    <Modal visible={!!uri && !locked} transparent={false} animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <SafeAreaView style={{ flex: 1 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            onPress={onClose}
            style={{ alignSelf: 'flex-end', width: 52, height: 52, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </Pressable>
          {uri ? (
            <Image source={{ uri }} resizeMode="contain" style={{ flex: 1 }} accessibilityLabel="Receipt photo" />
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
};

export default PhotoViewer;
