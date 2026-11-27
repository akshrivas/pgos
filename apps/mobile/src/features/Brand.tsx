import { LinearGradient } from 'expo-linear-gradient';
import { KeyRound } from 'lucide-react-native';
import { View } from 'react-native';
import { colors, T } from '../ui';

/** App mark: a key on an emerald tile. */
export function Brand({ size = 48, withName = false }: { size?: number; withName?: boolean }) {
  return (
    <View className="flex-row items-center">
      <LinearGradient
        colors={[colors.brand.DEFAULT, colors.brand.deep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: size, height: size, borderRadius: size * 0.3, alignItems: 'center', justifyContent: 'center' }}
      >
        <KeyRound size={size * 0.5} color="#fff" strokeWidth={2.2} />
      </LinearGradient>
      {withName ? (
        <T w="bold" className="ml-3 text-lg" style={{ letterSpacing: -0.3 }}>
          PG Manager
        </T>
      ) : null}
    </View>
  );
}
