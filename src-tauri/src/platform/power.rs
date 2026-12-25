use crate::models::PowerInfo;

pub trait PowerStatus: Send + Sync {
    fn query(&self) -> PowerInfo;
}

pub struct SystemPowerStatus;

impl PowerStatus for SystemPowerStatus {
    #[cfg(target_os = "windows")]
    fn query(&self) -> PowerInfo {
        use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
        let mut status: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
        let ok = unsafe { GetSystemPowerStatus(&mut status) };
        if ok == 0 {
            return PowerInfo {
                has_battery: false,
                is_plugged_in: true,
                battery_percent: None,
            };
        }
        // 128 = no system battery
        let has_battery = status.BatteryFlag != 128 && status.BatteryFlag != 255;
        let is_plugged_in = status.ACLineStatus != 0;
        let battery_percent = if has_battery && status.BatteryLifePercent <= 100 {
            Some(status.BatteryLifePercent as f32)
        } else {
            None
        };
        PowerInfo {
            has_battery,
            is_plugged_in,
            battery_percent,
        }
    }

    #[cfg(not(target_os = "windows"))]
    fn query(&self) -> PowerInfo {
        PowerInfo {
            has_battery: false,
            is_plugged_in: true,
            battery_percent: None,
        }
    }
}
