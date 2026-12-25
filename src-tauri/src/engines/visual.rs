//! Placeholder `VisualEngine` interface reserved for a future version (Section 3).
//! Nothing is exposed in the user interface in version 1.

#[allow(dead_code)]
pub trait VisualEngine: Send + Sync {
    fn describe_frame(&self, image_path: &std::path::Path) -> Result<Vec<String>, String>;
}
