package com.example.engine

object RustBridge {
    init {
        try {
            System.loadLibrary("tidyboxhub_core")
        } catch (e: UnsatisfiedLinkError) {
            // Fallback for non-native test environments
        }
    }

    external fun calculateSha256(input: String): String
}
