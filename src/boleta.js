
const PDFDocument = require('pdfkit');

const { generarQR } = require('./qr');

// ======================================
// GENERAR BOLETA PDF EN MEMORIA
// ======================================

async function generarBoleta(envio) {

    const qr = await generarQR(envio.codigo);

    const fecha = new Intl.DateTimeFormat('es-PE', {

        dateStyle: 'short',

        timeStyle: 'short',

        timeZone: 'America/Lima'

    }).format(new Date(envio.fecha_admision));

    return new Promise((resolve, reject) => {

        const doc = new PDFDocument({

            size: 'A4',

            margin: 32,

            info: {

                Title: `Constancia de envío ${envio.codigo}`,

                Author: 'CIVA Tracker',

                Subject: 'Constancia de envío de encomienda'

            }

        });

        const partes = [];

        doc.on('data', parte => partes.push(parte));

        doc.once('end', () => {

            resolve(Buffer.concat(partes));

        });

        doc.once('error', reject);

        const ancho = doc.page.width - 64;

        const morado = '#5B2C83';

        const gris = '#64748B';

        const oscuro = '#253044';

        // ==================================
        // SEPARADOR
        // ==================================

        function separador() {

            doc.moveDown(0.45);

            doc.moveTo(32, doc.y)

                .lineTo(32 + ancho, doc.y)

                .strokeColor('#E2E8F0')

                .stroke();

            doc.moveDown(0.7);

        }

        // ==================================
        // MOSTRAR DATOS
        // ==================================

        function dato(etiqueta, valor) {

            if (doc.y > doc.page.height - 85) {

                doc.addPage();

            }

            doc.font('Helvetica-Bold')

                .fontSize(9)

                .fillColor(gris)

                .text(etiqueta, {
                    width: ancho
                });

            doc.font('Helvetica')

                .fontSize(11)

                .fillColor(oscuro)

                .text(
                    String(valor ?? 'Sin información'),
                    { width: ancho }
                );

            doc.moveDown(0.45);

        }

        try {

            // ==================================
            // CABECERA
            // ==================================

            doc.font('Helvetica-Bold')

                .fontSize(23)

                .fillColor(morado)

                .text('CIVA TRACKER', {
                    align: 'center'
                });

            doc.font('Helvetica')

                .fontSize(10)

                .fillColor(gris)

                .text(
                    'Transporte y logística de encomiendas',
                    { align: 'center' }
                );

            doc.moveDown(0.7);

            doc.font('Helvetica-Bold')

                .fontSize(14)

                .fillColor(oscuro)

                .text('CONSTANCIA DE ENVÍO', {
                    align: 'center'
                });

            doc.font('Helvetica')

                .fontSize(9)

                .fillColor(gris)

                .text(
                    'Simulación académica · Sin validez tributaria',
                    { align: 'center' }
                );

            separador();

            // ==================================
            // CODIGO DE SEGUIMIENTO
            // ==================================

            doc.font('Helvetica-Bold')

                .fontSize(9)

                .fillColor(gris)

                .text('CÓDIGO DE SEGUIMIENTO', {
                    align: 'center'
                });

            doc.font('Helvetica-Bold')

                .fontSize(26)

                .fillColor(morado)

                .text(envio.codigo, {
                    align: 'center'
                });

            separador();

            // ==================================
            // INFORMACION DE ENCOMIENDA
            // ==================================

            dato(
                'Fecha de admisión',
                fecha
            );

            dato(
                'Cliente remitente',
                envio.cliente_nombre
            );

            dato(
                'Origen',
                envio.origen
            );

            dato(
                'Destino',
                envio.destino
            );

            dato(
                'Descripción',
                envio.descripcion
            );

            dato(
                'Peso',
                `${Number(envio.peso_kg).toFixed(2)} kg`
            );

            dato(
                'Destinatario',
                envio.destinatario_nombre
            );

            dato(
                'Teléfono del destinatario',
                envio.destinatario_telefono
            );

            // ==================================
            // CODIGO QR
            // ==================================

            if (doc.y + 175 > doc.page.height - 32) {

                doc.addPage();

            }

            separador();

            const y = doc.y;

            doc.image(

                qr,

                (doc.page.width - 90) / 2,

                y,

                {
                    width: 90
                }

            );

            doc.x = 32;

            doc.y = y + 96;

            doc.font('Helvetica')

                .fontSize(10)

                .fillColor(oscuro)

                .text(
                    'Escanea el QR para consultar tu envío.',
                    { align: 'center' }
                );

            doc.fontSize(9)

                .fillColor(gris)

                .text(
                    'Conserva tu código. El rastreo requiere iniciar sesión.',
                    { align: 'center' }
                );

            doc.moveDown(0.7);

            doc.fontSize(10)

                .fillColor(morado)

                .text(
                    'Gracias por confiar en CIVA Tracker.',
                    { align: 'center' }
                );

            doc.end();

        } catch (error) {

            doc.destroy();

            reject(error);

        }

    });
}

module.exports = { generarBoleta };
