use indrajala_core::FixedRingBuffer;
use proptest::prelude::*;

proptest! {
    #![proptest_config(ProptestConfig::with_cases(1000))]

    #[test]
    fn prop_ring_buffer_never_exceeds_capacity(values in proptest::collection::vec(any::<u16>(), 0..200)) {
        let mut buffer = FixedRingBuffer::<u16, 16>::new();
        for value in values {
            let _ = buffer.push(value);
            prop_assert!(buffer.len() <= buffer.capacity());
        }
    }

    #[test]
    fn prop_ring_buffer_fifo_prefix(values in proptest::collection::vec(any::<u8>(), 0..16)) {
        let mut buffer = FixedRingBuffer::<u8, 16>::new();
        for value in &values {
            prop_assert!(buffer.push(*value).is_ok());
        }
        for expected in values {
            prop_assert_eq!(buffer.pop(), Some(expected));
        }
        prop_assert!(buffer.pop().is_none());
    }
}
