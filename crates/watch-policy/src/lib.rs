/// Each offered resolution competes with the current best. Zero means no match yet.
#[no_mangle]
pub extern "C" fn prefer(best: u32, candidate: u32) -> u32 {
    if candidate <= 1080 {
        best.max(candidate)
    } else {
        best
    }
}

/// Allow two milliseconds of callback jitter at the selected frame cap.
#[no_mangle]
pub extern "C" fn sample_due(elapsed_ms: u32, fps: u32) -> u32 {
    u32::from(elapsed_ms.saturating_add(2) >= 1000_u32.div_ceil(fps.clamp(5, 60)))
}

#[cfg(test)]
mod tests {
    #[test]
    fn sample_only_due_frames() {
        assert_eq!(super::sample_due(64, 15), 0);
        assert_eq!(super::sample_due(65, 15), 1);
        assert_eq!(super::sample_due(16, 60), 1);
        assert_eq!(super::sample_due(100, 0), 0);
        assert_eq!(super::sample_due(10, 120), 0);
    }
    fn choose(levels: &[u32]) -> u32 {
        levels
            .iter()
            .copied()
            .fold(0, |best, next| super::prefer(best, next))
    }
    #[test]
    fn target_wins_in_any_order() {
        assert_eq!(choose(&[2160, 1080, 720]), 1080);
        assert_eq!(choose(&[720, 1080, 1440]), 1080);
    }
    #[test]
    fn lower_fallback_or_leave_unchanged() {
        assert_eq!(choose(&[480, 720, 360]), 720);
        assert_eq!(choose(&[1440]), 0);
        assert_eq!(choose(&[]), 0);
    }
}
