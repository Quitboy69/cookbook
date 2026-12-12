import QtQuick 2.0;
import calamares.slideshow 1.0;

Presentation
{
    id: presentation

    Timer {
        interval: 12000
        running: presentation.activatedInCalamares
        repeat: true
        onTriggered: presentation.goToNextSlide()
    }

    function onActivate() { presentation.currentSlide = 0; }
    function onLeave() { }

    Slide {
        Rectangle { anchors.fill: parent; gradient: Gradient { GradientStop { position: 0.0; color: "#0B0F22" } GradientStop { position: 1.0; color: "#04060D" } } }
        Image { id: logo0; source: "logo.png"; width: 88; height: 88; fillMode: Image.PreserveAspectFit; smooth: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: parent.top; anchors.topMargin: parent.height * 0.14 }
        Text { id: titel0; text: "Vela Linux wird installiert"; color: "#ffffff"; font.pixelSize: 28; font.bold: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: logo0.bottom; anchors.topMargin: 24 }
        Text { text: "Lehn dich zurück – Vela richtet gerade dein System ein. Danach sieht alles so aus wie in der Live-Sitzung: GNOME, Dock unten, dunkles Design."; color: "#B4BCD8"; font.pixelSize: 16; wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter; width: parent.width * 0.72; lineHeight: 1.25
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: titel0.bottom; anchors.topMargin: 16 }
    }

    Slide {
        Rectangle { anchors.fill: parent; gradient: Gradient { GradientStop { position: 0.0; color: "#0B0F22" } GradientStop { position: 1.0; color: "#04060D" } } }
        Image { id: logo1; source: "logo.png"; width: 88; height: 88; fillMode: Image.PreserveAspectFit; smooth: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: parent.top; anchors.topMargin: parent.height * 0.14 }
        Text { id: titel1; text: "Spielen"; color: "#ffffff"; font.pixelSize: 28; font.bold: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: logo1.bottom; anchors.topMargin: 24 }
        Text { text: "Steam, Lutris, GameMode und MangoHud sind schon dabei. Mit »vela-kernel xanmod« bekommst du einen Kernel, der zu deiner CPU passt, mit »vela-treiber« die passenden Grafiktreiber."; color: "#B4BCD8"; font.pixelSize: 16; wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter; width: parent.width * 0.72; lineHeight: 1.25
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: titel1.bottom; anchors.topMargin: 16 }
    }

    Slide {
        Rectangle { anchors.fill: parent; gradient: Gradient { GradientStop { position: 0.0; color: "#0B0F22" } GradientStop { position: 1.0; color: "#04060D" } } }
        Image { id: logo2; source: "logo.png"; width: 88; height: 88; fillMode: Image.PreserveAspectFit; smooth: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: parent.top; anchors.topMargin: parent.height * 0.14 }
        Text { id: titel2; text: "Arbeiten"; color: "#ffffff"; font.pixelSize: 28; font.bold: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: logo2.bottom; anchors.topMargin: 24 }
        Text { text: "LibreOffice, Evolution, Kalender, GIMP und Inkscape für Büro und Kreatives – alles auf Deutsch."; color: "#B4BCD8"; font.pixelSize: 16; wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter; width: parent.width * 0.72; lineHeight: 1.25
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: titel2.bottom; anchors.topMargin: 16 }
    }

    Slide {
        Rectangle { anchors.fill: parent; gradient: Gradient { GradientStop { position: 0.0; color: "#0B0F22" } GradientStop { position: 1.0; color: "#04060D" } } }
        Image { id: logo3; source: "logo.png"; width: 88; height: 88; fillMode: Image.PreserveAspectFit; smooth: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: parent.top; anchors.topMargin: parent.height * 0.14 }
        Text { id: titel3; text: "Werkzeuge"; color: "#ffffff"; font.pixelSize: 28; font.bold: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: logo3.bottom; anchors.topMargin: 24 }
        Text { text: "Wireshark, Nmap und weitere Analysewerkzeuge liegen im Ordner »Werkzeuge«. Bitte nur auf eigenen Systemen oder mit Erlaubnis verwenden."; color: "#B4BCD8"; font.pixelSize: 16; wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter; width: parent.width * 0.72; lineHeight: 1.25
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: titel3.bottom; anchors.topMargin: 16 }
    }

    Slide {
        Rectangle { anchors.fill: parent; gradient: Gradient { GradientStop { position: 0.0; color: "#0B0F22" } GradientStop { position: 1.0; color: "#04060D" } } }
        Image { id: logo4; source: "logo.png"; width: 88; height: 88; fillMode: Image.PreserveAspectFit; smooth: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: parent.top; anchors.topMargin: parent.height * 0.14 }
        Text { id: titel4; text: "Windows-Programme"; color: "#ffffff"; font.pixelSize: 28; font.bold: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: logo4.bottom; anchors.topMargin: 24 }
        Text { text: "Wine startet viele Windows-Programme direkt, Boxen führt ganze Windows-Installationen in einer virtuellen Maschine aus."; color: "#B4BCD8"; font.pixelSize: 16; wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter; width: parent.width * 0.72; lineHeight: 1.25
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: titel4.bottom; anchors.topMargin: 16 }
    }

    Slide {
        Rectangle { anchors.fill: parent; gradient: Gradient { GradientStop { position: 0.0; color: "#0B0F22" } GradientStop { position: 1.0; color: "#04060D" } } }
        Image { id: logo5; source: "logo.png"; width: 88; height: 88; fillMode: Image.PreserveAspectFit; smooth: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: parent.top; anchors.topMargin: parent.height * 0.14 }
        Text { id: titel5; text: "Deine Wahl"; color: "#ffffff"; font.pixelSize: 28; font.bold: true
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: logo5.bottom; anchors.topMargin: 24 }
        Text { text: "Was du nicht brauchst, entfernst du nach dem ersten Start im Willkommensdialog oder später mit »vela-profile«."; color: "#B4BCD8"; font.pixelSize: 16; wrapMode: Text.WordWrap
                horizontalAlignment: Text.AlignHCenter; width: parent.width * 0.72; lineHeight: 1.25
                anchors.horizontalCenter: parent.horizontalCenter; anchors.top: titel5.bottom; anchors.topMargin: 16 }
    }

}
